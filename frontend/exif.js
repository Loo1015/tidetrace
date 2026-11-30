'use strict';

// Pure-JS zero-dependency EXIF parser (DateTimeOriginal, GPS, Camera, Orientation)
// with a compact offline city table (~180 major Chinese & international cities)
// for human-readable place hints without external API calls.
globalThis.LifelineExif = (() => {
  const HEAD_BYTES = 131072;
  const pad2 = n => String(n).padStart(2, '0');

  // [name, lat, lng, radiusKm(optional, default 55)]
  const CITIES = [
    // 直辖市 & 港澳台
    ['北京', 39.9042, 116.4074, 85], ['上海', 31.2304, 121.4737, 65],
    ['天津', 39.0842, 117.2009, 65], ['重庆', 29.5630, 106.5516, 85],
    ['香港', 22.3193, 114.1694, 30], ['澳门', 22.1987, 113.5439, 15],
    ['台北', 25.0330, 121.5654, 40], ['高雄', 22.6273, 120.3014, 40],
    ['台中', 24.1477, 120.6736, 40], ['台南', 22.9999, 120.2269, 35],
    // 华东
    ['杭州', 30.2741, 120.1551, 65], ['宁波', 29.8683, 121.5440, 55],
    ['温州', 27.9943, 120.6994, 55], ['嘉兴', 30.7461, 120.7555, 45],
    ['湖州', 30.8943, 120.0868, 45], ['绍兴', 30.0303, 120.5802, 45],
    ['金华', 29.0791, 119.6474, 50], ['台州', 28.6564, 121.4208, 50],
    ['舟山', 29.9855, 122.2072, 45], ['丽水', 28.4676, 119.9228, 50],
    ['南京', 32.0603, 118.7969, 60], ['苏州', 31.2989, 120.5853, 50],
    ['无锡', 31.4912, 120.3119, 45], ['常州', 31.8112, 119.9741, 45],
    ['南通', 31.9802, 120.8943, 50], ['扬州', 32.3942, 119.4129, 45],
    ['镇江', 32.1878, 119.4258, 40], ['徐州', 34.2058, 117.2841, 55],
    ['连云港', 34.5967, 119.2216, 50], ['盐城', 33.3474, 120.1636, 55],
    ['合肥', 31.8206, 117.2272, 60], ['芜湖', 31.3529, 118.4329, 45],
    ['黄山', 29.7147, 118.3375, 55], ['安庆', 30.5429, 117.0635, 50],
    ['福州', 26.0745, 119.2965, 55], ['厦门', 24.4798, 118.0894, 40],
    ['泉州', 24.8741, 118.6757, 45], ['漳州', 24.5130, 117.6471, 45],
    ['武夷山', 27.7560, 118.0352, 45],
    ['南昌', 28.6829, 115.8582, 55], ['九江', 29.7051, 116.0019, 50],
    ['景德镇', 29.2688, 117.1784, 45], ['赣州', 25.8318, 114.9336, 55],
    ['上饶', 28.4549, 117.9434, 55],
    ['济南', 36.6512, 117.1201, 60], ['青岛', 36.0671, 120.3826, 60],
    ['烟台', 37.4638, 121.4479, 55], ['威海', 37.5131, 122.1204, 45],
    ['潍坊', 36.7067, 119.1618, 55], ['济宁', 35.4149, 116.5871, 50],
    ['泰安', 36.2003, 117.0876, 45], ['临沂', 35.1047, 118.3564, 55],
    ['淄博', 36.8135, 118.0550, 45],
    // 华南
    ['广州', 23.1291, 113.2644, 55], ['深圳', 22.5431, 114.0579, 40],
    ['珠海', 22.2710, 113.5767, 35], ['佛山', 23.0215, 113.1214, 35],
    ['东莞', 23.0207, 113.7518, 35], ['中山', 22.5176, 113.3928, 35],
    ['惠州', 23.1118, 114.4162, 50], ['汕头', 23.3541, 116.6820, 45],
    ['潮州', 23.6570, 116.6226, 40], ['湛江', 21.2707, 110.3594, 55],
    ['江门', 22.5787, 113.0819, 45], ['肇庆', 23.0472, 112.4651, 50],
    ['南宁', 22.8170, 108.3665, 60], ['桂林', 25.2736, 110.2900, 65],
    ['柳州', 24.3255, 109.4159, 55], ['北海', 21.4813, 109.1201, 45],
    ['海口', 20.0440, 110.1983, 50], ['三亚', 18.2528, 109.5120, 55],
    ['万宁', 18.7953, 110.3897, 40], ['陵水', 18.5060, 110.0372, 35],
    // 华中
    ['武汉', 30.5928, 114.3055, 65], ['宜昌', 30.6919, 111.2865, 55],
    ['襄阳', 32.0090, 112.1224, 55], ['恩施', 30.2722, 109.4869, 60],
    ['长沙', 28.2282, 112.9388, 60], ['张家界', 29.1171, 110.4792, 55],
    ['岳阳', 29.3571, 113.1289, 50], ['湘潭', 27.8297, 112.9440, 35],
    ['株洲', 27.8274, 113.1338, 35], ['衡阳', 26.8938, 112.5719, 50],
    ['凤凰', 27.9483, 109.5996, 40],
    ['郑州', 34.7466, 113.6253, 60], ['洛阳', 34.6197, 112.4540, 55],
    ['开封', 34.7972, 114.3076, 45], ['南阳', 32.9906, 112.5283, 55],
    ['安阳', 36.0976, 114.3928, 50],
    // 华北 & 东北
    ['石家庄', 38.0428, 114.5149, 60], ['唐山', 39.6309, 118.1802, 55],
    ['秦皇岛', 39.9354, 119.6005, 50], ['保定', 38.8739, 115.4648, 55],
    ['承德', 40.9515, 117.9634, 55], ['张家口', 40.7675, 114.8863, 60],
    ['太原', 37.8706, 112.5489, 55], ['大同', 40.0768, 113.3001, 55],
    ['平遥', 37.1892, 112.1763, 40],
    ['呼和浩特', 40.8414, 111.7519, 60], ['包头', 40.6574, 109.8404, 55],
    ['呼伦贝尔', 49.2116, 119.7657, 90], ['鄂尔多斯', 39.6083, 109.7813, 65],
    ['沈阳', 41.8057, 123.4315, 65], ['大连', 38.9140, 121.6147, 60],
    ['丹东', 40.0005, 124.3544, 50],
    ['长春', 43.8171, 125.3235, 65], ['吉林', 43.8379, 126.5496, 55],
    ['延吉', 42.8913, 129.5089, 55], ['长白山', 42.0061, 128.0555, 60],
    ['哈尔滨', 45.8038, 126.5350, 70], ['齐齐哈尔', 47.3543, 123.9182, 60],
    ['牡丹江', 44.5517, 129.6332, 60], ['漠河', 52.9720, 122.5363, 70],
    // 西南
    ['成都', 30.5728, 104.0668, 70], ['绵阳', 31.4675, 104.6791, 55],
    ['乐山', 29.5521, 103.7656, 50], ['宜宾', 28.7518, 104.6434, 55],
    ['南充', 30.8378, 106.1107, 50], ['泸州', 28.8718, 105.4423, 50],
    ['西昌', 27.8946, 102.2641, 60], ['九寨沟', 33.2600, 103.9186, 60],
    ['康定', 30.0507, 101.9625, 65], ['稻城', 29.0376, 100.2981, 65],
    ['昆明', 24.8801, 102.8329, 65], ['大理', 25.6065, 100.2676, 60],
    ['丽江', 26.8550, 100.2278, 60], ['香格里拉', 27.8269, 99.7060, 65],
    ['西双版纳', 22.0074, 100.7974, 65], ['腾冲', 25.0206, 98.4906, 55],
    ['贵阳', 26.6470, 106.6302, 60], ['遵义', 27.7257, 106.9274, 55],
    ['安顺', 26.2531, 105.9476, 50],
    ['拉萨', 29.6500, 91.1000, 70], ['林芝', 29.6491, 94.3615, 70],
    ['日喀则', 29.2669, 88.8806, 65],
    // 西北
    ['西安', 34.3416, 108.9398, 65], ['咸阳', 34.3296, 108.7090, 35],
    ['延安', 36.5854, 109.4896, 55], ['汉中', 33.0675, 107.0233, 55],
    ['兰州', 36.0611, 103.8343, 60], ['敦煌', 40.1421, 94.6618, 65],
    ['张掖', 38.9259, 100.4498, 60], ['天水', 34.5809, 105.7249, 50],
    ['西宁', 36.6171, 101.7782, 60], ['青海湖', 36.8900, 100.2000, 75],
    ['银川', 38.4872, 106.2309, 60], ['中卫', 37.5002, 105.1968, 55],
    ['乌鲁木齐', 43.8256, 87.6168, 70], ['喀什', 39.4677, 75.9897, 65],
    ['伊宁', 43.9169, 81.3241, 65], ['吐鲁番', 42.9513, 89.1898, 60],
    ['阿勒泰', 47.8449, 88.1413, 75], ['喀纳斯', 48.7167, 87.0167, 65],
    // 常见海外城市
    ['东京', 35.6762, 139.6503, 60], ['大阪', 34.6937, 135.5023, 50],
    ['京都', 35.0116, 135.7681, 35], ['札幌', 43.0618, 141.3545, 55],
    ['福冈', 33.5902, 130.4017, 45], ['冲绳', 26.2124, 127.6809, 55],
    ['首尔', 37.5665, 126.9780, 55], ['釜山', 35.1796, 129.0756, 45],
    ['济州', 33.4996, 126.5312, 45], ['新加坡', 1.3521, 103.8198, 30],
    ['曼谷', 13.7563, 100.5018, 55], ['清迈', 18.7883, 98.9853, 50],
    ['普吉', 7.8804, 98.3923, 45], ['吉隆坡', 3.1390, 101.6869, 45],
    ['巴厘岛', -8.4095, 115.1889, 55], ['河内', 21.0285, 105.8542, 45],
    ['胡志明市', 10.8231, 106.6297, 45], ['迪拜', 25.2048, 55.2708, 50],
    ['伦敦', 51.5074, -0.1278, 55], ['巴黎', 48.8566, 2.3522, 55],
    ['罗马', 41.9028, 12.4964, 50], ['米兰', 45.4642, 9.1900, 45],
    ['巴塞罗那', 41.3874, 2.1686, 45], ['马德里', 40.4168, -3.7038, 50],
    ['柏林', 52.5200, 13.4050, 50], ['慕尼黑', 48.1351, 11.5820, 45],
    ['阿姆斯特丹', 52.3676, 4.9041, 40], ['苏黎世', 47.3769, 8.5417, 40],
    ['维也纳', 48.2082, 16.3738, 45], ['布拉格', 50.0755, 14.4378, 45],
    ['伊斯坦布尔', 41.0082, 28.9784, 55], ['莫斯科', 55.7558, 37.6173, 65],
    ['纽约', 40.7128, -74.0060, 60], ['洛杉矶', 34.0522, -118.2437, 70],
    ['旧金山', 37.7749, -122.4194, 55], ['西雅图', 47.6062, -122.3321, 55],
    ['波士顿', 42.3601, -71.0589, 50], ['芝加哥', 41.8781, -87.6298, 55],
    ['温哥华', 49.2827, -123.1207, 55], ['多伦多', 43.6532, -79.3832, 60],
    ['悉尼', -33.8688, 151.2093, 60], ['墨尔本', -37.8136, 144.9631, 60],
    ['奥克兰', -36.8509, 174.7645, 50]
  ];

  function distanceKm(lat1, lng1, lat2, lng2) {
    const toRad = d => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function resolvePlace(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
    let bestName = '';
    let bestDist = Infinity;
    for (const [name, cLat, cLng, radius = 55] of CITIES) {
      if (Math.abs(lat - cLat) > 1.5 || Math.abs(lng - cLng) > 2.0) continue;
      const d = distanceKm(lat, lng, cLat, cLng);
      if (d <= radius && d < bestDist) {
        bestDist = d;
        bestName = name;
      }
    }
    return bestName;
  }

  function readAscii(view, start, length) {
    let out = '';
    const end = Math.min(view.byteLength, start + length);
    for (let i = start; i < end; i++) {
      const ch = view.getUint8(i);
      if (ch === 0) break;
      out += String.fromCharCode(ch);
    }
    return out.trim();
  }

  function readRational(view, offset, le) {
    if (offset + 8 > view.byteLength) return NaN;
    const num = view.getUint32(offset, le);
    const den = view.getUint32(offset + 4, le);
    return den ? num / den : NaN;
  }

  function readTagValue(view, tiffStart, entryOffset, le) {
    const type = view.getUint16(entryOffset + 2, le);
    const count = view.getUint32(entryOffset + 4, le);
    const typeSizes = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8};
    const size = (typeSizes[type] || 0) * count;
    if (!size) return null;
    const valueOffset = size <= 4 ? entryOffset + 8 : tiffStart + view.getUint32(entryOffset + 8, le);
    if (valueOffset < 0 || valueOffset + size > view.byteLength) return null;

    if (type === 2) return readAscii(view, valueOffset, count);
    if (type === 3) {
      if (count === 1) return view.getUint16(valueOffset, le);
      const arr = [];
      for (let i = 0; i < count; i++) arr.push(view.getUint16(valueOffset + i * 2, le));
      return arr;
    }
    if (type === 4) {
      if (count === 1) return view.getUint32(valueOffset, le);
      const arr = [];
      for (let i = 0; i < count; i++) arr.push(view.getUint32(valueOffset + i * 4, le));
      return arr;
    }
    if (type === 5) {
      if (count === 1) return readRational(view, valueOffset, le);
      const arr = [];
      for (let i = 0; i < count; i++) arr.push(readRational(view, valueOffset + i * 8, le));
      return arr;
    }
    return null;
  }

  function readIfd(view, tiffStart, ifdRelOffset, le) {
    const tags = new Map();
    const base = tiffStart + ifdRelOffset;
    if (ifdRelOffset <= 0 || base + 2 > view.byteLength) return tags;
    const count = view.getUint16(base, le);
    for (let i = 0; i < count; i++) {
      const entry = base + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, le);
      tags.set(tag, readTagValue(view, tiffStart, entry, le));
    }
    return tags;
  }

  function parseExifDate(raw) {
    if (typeof raw !== 'string') return null;
    const m = raw.match(/^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const date = `${m[1]}-${pad2(mo)}-${pad2(d)}`;
    const time = m[4] ? `${m[4]}:${m[5]}:${m[6]}` : '';
    return {date, time, raw};
  }

  function dmsToDecimal(dms, ref) {
    if (!Array.isArray(dms) || dms.length < 3) return NaN;
    const [d, m, s] = dms;
    if (![d, m, s].every(Number.isFinite)) return NaN;
    let val = d + m / 60 + s / 3600;
    if (ref === 'S' || ref === 'W') val = -val;
    return Number.isFinite(val) ? val : NaN;
  }

  function formatGps(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
    const ns = lat >= 0 ? 'N' : 'S';
    const ew = lng >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(4)}°${ns}, ${Math.abs(lng).toFixed(4)}°${ew}`;
  }

  function parseTiff(view, tiffStart) {
    if (tiffStart + 8 > view.byteLength) return null;
    const endian = view.getUint16(tiffStart, false);
    if (endian !== 0x4949 && endian !== 0x4d4d) return null;
    const le = endian === 0x4949;
    if (view.getUint16(tiffStart + 2, le) !== 0x002a) return null;
    const ifd0Offset = view.getUint32(tiffStart + 4, le);
    const ifd0 = readIfd(view, tiffStart, ifd0Offset, le);

    const exifPtr = ifd0.get(0x8769);
    const gpsPtr = ifd0.get(0x8825);
    const exifIfd = typeof exifPtr === 'number' ? readIfd(view, tiffStart, exifPtr, le) : new Map();
    const gpsIfd = typeof gpsPtr === 'number' ? readIfd(view, tiffStart, gpsPtr, le) : new Map();

    const dateInfo =
      parseExifDate(exifIfd.get(0x9003)) ||
      parseExifDate(exifIfd.get(0x9004)) ||
      parseExifDate(ifd0.get(0x0132));

    const lat = dmsToDecimal(gpsIfd.get(0x0002), gpsIfd.get(0x0001));
    const lng = dmsToDecimal(gpsIfd.get(0x0004), gpsIfd.get(0x0003));
    const hasGps = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);

    const make = typeof ifd0.get(0x010f) === 'string' ? ifd0.get(0x010f) : '';
    const model = typeof ifd0.get(0x0110) === 'string' ? ifd0.get(0x0110) : '';
    const camera = [make, model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const orientation = typeof ifd0.get(0x0112) === 'number' ? ifd0.get(0x0112) : 1;

    if (!dateInfo && !hasGps && !camera) return null;
    return {
      date: dateInfo?.date || '',
      time: dateInfo?.time || '',
      lat: hasGps ? Number(lat.toFixed(6)) : null,
      lng: hasGps ? Number(lng.toFixed(6)) : null,
      gpsText: hasGps ? formatGps(lat, lng) : '',
      place: hasGps ? resolvePlace(lat, lng) : '',
      camera,
      orientation
    };
  }

  function findJpegExifOffset(view) {
    if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) return -1;
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
        continue;
      }
      const segLen = view.getUint16(offset + 2, false);
      if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;
      if (marker === 0xe1 && segLen >= 8 && readAscii(view, offset + 4, 6) === 'Exif') {
        return offset + 10;
      }
      offset += 2 + segLen;
    }
    return -1;
  }

  function findPngExifOffset(view) {
    if (view.byteLength < 16 || view.getUint32(0, false) !== 0x89504e47) return -1;
    let offset = 8;
    while (offset + 12 <= view.byteLength) {
      const len = view.getUint32(offset, false);
      const type = readAscii(view, offset + 4, 4);
      if (type === 'eXIf' && offset + 8 + len <= view.byteLength) return offset + 8;
      if (type === 'IEND') break;
      offset += 12 + len;
    }
    return -1;
  }

  async function parse(file) {
    if (!(file instanceof Blob) || file.size < 16) return null;
    try {
      const buf = await file.slice(0, Math.min(file.size, HEAD_BYTES)).arrayBuffer();
      const view = new DataView(buf);
      let tiffStart = findJpegExifOffset(view);
      if (tiffStart < 0) tiffStart = findPngExifOffset(view);
      if (tiffStart < 0) return null;
      return parseTiff(view, tiffStart);
    } catch {
      return null;
    }
  }

  async function parseMany(files) {
    const list = Array.from(files || []);
    const items = [];
    for (const file of list) {
      const info = await parse(file);
      if (info) items.push({name: file.name || '', ...info});
    }
    if (!items.length) return null;
    const dates = items.map(x => x.date).filter(Boolean).sort();
    const withPlace = items.find(x => x.place);
    const withGps = withPlace || items.find(x => x.gpsText);
    const withCam = items.find(x => x.camera);
    return {
      date: dates[0] || '',
      time: items.find(x => x.date === dates[0])?.time || '',
      lat: withGps?.lat ?? null,
      lng: withGps?.lng ?? null,
      gpsText: withGps?.gpsText || '',
      place: withPlace?.place || '',
      camera: withCam?.camera || '',
      items
    };
  }

  return {parse, parseMany, formatGps, resolvePlace};
})();
