import { assertDomain } from '@tidetrace/core';

export type MobileNavLayer = 'tab' | 'detail' | 'drawer' | 'modal' | 'lightbox';

export interface MobileNavPeek {
  readonly layer: MobileNavLayer;
  readonly id: string;
}

export interface CapacitorBackButtonEvent {
  readonly canGoBack: boolean;
}

export interface CapacitorPluginListenerHandle {
  remove(): Promise<void> | void;
}

export interface CapacitorAppPluginLike {
  addListener(
    eventName: 'backButton',
    listenerFunc: (event: CapacitorBackButtonEvent) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
}

export interface PopStateTargetLike {
  addEventListener(type: 'popstate', listener: (event: unknown) => void): void;
  removeEventListener(type: 'popstate', listener: (event: unknown) => void): void;
}

const LAYER_PRIORITY: Readonly<Record<MobileNavLayer, number>> = {
  tab: 0,
  detail: 1,
  drawer: 2,
  modal: 3,
  lightbox: 4,
};

interface NavStackEntry {
  readonly layer: MobileNavLayer;
  readonly id: string;
  readonly priority: number;
  readonly seq: number;
  readonly onDismiss: () => void;
}

/**
 * Mobile priority back-navigation stack:
 * lightbox (4) -> modal (3) -> drawer (2) -> detail (1) -> non-root tab (0) -> root tab (empty, returns false).
 */
export class MobileNavigationStack {
  private readonly entries = new Map<string, NavStackEntry>();
  private seqCounter = 0;

  push(layer: MobileNavLayer, id: string, onDismiss: () => void): () => void {
    assertDomain(
      Object.prototype.hasOwnProperty.call(LAYER_PRIORITY, layer),
      `无效的移动端导航层级：${String(layer)}`,
    );
    assertDomain(typeof id === 'string' && id.trim().length > 0, '导航栈条目 ID 不能为空');
    assertDomain(typeof onDismiss === 'function', 'onDismiss 必须为函数');

    const seq = ++this.seqCounter;
    this.entries.set(id, {
      layer,
      id,
      priority: LAYER_PRIORITY[layer],
      seq,
      onDismiss,
    });

    return () => {
      const current = this.entries.get(id);
      if (current && current.seq === seq) {
        this.entries.delete(id);
      }
    };
  }

  remove(id: string): boolean {
    return this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }

  private findTop(): NavStackEntry | null {
    let best: NavStackEntry | null = null;
    for (const entry of this.entries.values()) {
      if (
        best === null ||
        entry.priority > best.priority ||
        (entry.priority === best.priority && entry.seq > best.seq)
      ) {
        best = entry;
      }
    }
    return best;
  }

  peek(): MobileNavPeek | null {
    const top = this.findTop();
    return top ? { layer: top.layer, id: top.id } : null;
  }

  handleBackButton(): boolean {
    const top = this.findTop();
    if (!top) return false;
    // Remove before invoking callback so re-entrant remove/back calls or throws cannot loop or jam.
    this.entries.delete(top.id);
    top.onDismiss();
    return true;
  }
}

export function bindCapacitorBackButton(
  appPlugin: CapacitorAppPluginLike,
  stack: MobileNavigationStack,
  onRootBack?: (event: CapacitorBackButtonEvent) => void,
): () => void {
  assertDomain(
    appPlugin != null && typeof appPlugin.addListener === 'function',
    'Capacitor App 插件缺少 addListener 方法',
  );

  let disposed = false;
  let resolvedHandle: CapacitorPluginListenerHandle | null = null;
  let removed = false;

  const removeHandle = (handle: CapacitorPluginListenerHandle): void => {
    if (removed) return;
    removed = true;
    void Promise.resolve(handle.remove()).catch(() => {});
  };

  const listener = (event: CapacitorBackButtonEvent): void => {
    if (disposed) return;
    const handled = stack.handleBackButton();
    if (!handled) {
      onRootBack?.({ canGoBack: Boolean(event?.canGoBack) });
    }
  };

  const maybeHandle = appPlugin.addListener('backButton', listener);
  void Promise.resolve(maybeHandle).then(
    (handle) => {
      if (!handle || typeof handle.remove !== 'function') return;
      if (disposed) {
        removeHandle(handle);
      } else {
        resolvedHandle = handle;
      }
    },
    () => {
      // Ignore rejected registration after listener setup failure.
    },
  );

  return () => {
    if (disposed) return;
    disposed = true;
    if (resolvedHandle) {
      removeHandle(resolvedHandle);
      resolvedHandle = null;
    }
  };
}

export function bindWindowPopState(
  win: PopStateTargetLike,
  stack: MobileNavigationStack,
  onRootBack?: (event: unknown) => void,
): () => void {
  assertDomain(
    win != null &&
      typeof win.addEventListener === 'function' &&
      typeof win.removeEventListener === 'function',
    'popstate 宿主缺少事件监听接口',
  );

  let disposed = false;
  const listener = (event: unknown): void => {
    if (disposed) return;
    if (!stack.handleBackButton()) {
      onRootBack?.(event);
    }
  };

  win.addEventListener('popstate', listener);
  return () => {
    if (disposed) return;
    disposed = true;
    win.removeEventListener('popstate', listener);
  };
}
