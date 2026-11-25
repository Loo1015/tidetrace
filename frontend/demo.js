'use strict';

globalThis.lifelineDemo = async () => {
  const L = Lifeline;
  const data = L.empty('苏屿的人生记录本', true);
  // 演示默认 4 类（亲人 / 同学 / 朋友 / TA）+ 2 个自定义星色类别（良师 / 毛孩子）
  data.meta.personCategories = ['亲人', '同学', '朋友', 'TA', '良师', '毛孩子'];
  data.meta.personCategoryColors = {'良师': '#c5a6ff', '毛孩子': '#f8b688'};

  const people = [
    ['林真', ['亲人'], '我妈，退休小学音乐老师，永远先问晚饭吃了什么',
      '每次打电话都像查岗，问完晚饭问天气。后来离家越远，才越觉得那些重复的唠叨是全世界最安稳的声音。',
      ['妈妈', '林老师'], '1965-05-12', '听戏、种阳台的月季、逛早市'],
    ['苏建国', ['亲人'], '我爸，老机械厂技术员，家里坏了什么都能修好',
      '话很少，手里总提着工具箱。送我上大学那天他在站台站了很久，车开动后才抬手挥了一下。',
      ['爸爸', '老苏'], '1963-10-03', '下象棋、泡老茶、修自行车'],
    ['苏念', ['TA'], '我的伴侣，建筑师，周末爱逛老城区和旧书店',
      '和她一起散步不需要找话题，路过梧桐树下的旧洋房，她总会停下来看屋檐和窗框。',
      ['念念'], '1993-08-19', '速写、老建筑、手冲咖啡'],
    ['周舟', ['同学', '朋友'], '高中同桌，后来一起考去同一座城市读大学',
      '高二开学忘带尺子，他把自己的从中间掰开分我一半，后来十年有事还是第一个找他商量。',
      ['老周'], '1992-03-27', '跑步、看球、吃宵夜'],
    ['何骁', ['同学', '朋友'], '大学 407 室友，熄灯后在阳台弹民谣吉他',
      '报到那天帮我把两大箱行李扛上四楼，第一晚没带台灯，他把自己的挪到两张书桌正中间。',
      ['老何'], '1992-11-08', '吉他、羽毛球、自驾'],
    ['叶弥', ['朋友', '同学'], '大学摄影社搭档，手里常年挂着一台老胶片机',
      '是她把我带进胶片坑的。每次拍完一卷，我们就在暗房门口猜哪几张没过曝。',
      ['阿弥'], '1993-01-14', '胶片摄影、逛菜市场、收集明信片'],
    ['唐澄', ['朋友'], '沪漂第一份工作的并肩搭档',
      '租下第一间朝西小屋那晚，他提着两只马克杯过来帮我装书架，也是他陪我熬过第一个上线通宵。',
      ['老唐'], '1990-07-06', '做饭、徒步、精酿'],
    ['顾桥', ['朋友'], '街角独立书店店主，总在吧台留一杯温茶',
      '他的书店不大，下雨天玻璃窗起雾，走进去总能碰到几本刚好想读的旧版散文。',
      ['老顾'], '1984-12-21', '淘旧书、煮茶、写毛笔字'],
    ['陈慧', ['良师'], '高中语文老师，批改周记比我们写得还长',
      '高三晚自习后去办公室问题，她看我直打哈欠，直接把卷子合上，让我先回去睡够八小时。',
      ['陈老师'], '1972-09-02', '读书、写信、养兰花'],
    ['橘子', ['毛孩子'], '2022 年深秋在梧桐路捡回家的小橘猫',
      '刚来时缩在纸箱里不敢出声，现在每天下午准时霸占阳台最暖的那块地毯打呼噜。',
      ['大橘'], '2022-10-15', '晒太阳、追光斑、扒拉快递箱']
  ];
  data.persons = people.map(([name, categories, role, view, aliases, birthday, hobbies]) =>
    ({...L.person(name), categories, role, view, aliases, birthday, hobbies}));

  // 5 幕（第 04 幕刻意与第 03、05 幕时间重叠，演示时间线「多层重叠幕轨道」）
  const acts = [
    ['梧桐街的童年与中学', '1998', '2010', '小学到高中都在老家度过，放学路上的梧桐树影和老院子是最早的底色。'],
    ['珞珈山下四年', '2010', '2014', '坐着火车第一次远行，在宿舍、图书馆和社团里认识了一辈子联络的朋友。'],
    ['沪漂站稳脚跟', '2014', '2021', '租房、加班、交出第一个独立项目，慢慢在这座大城市有了落脚的灯火。'],
    ['业余胶片记录计划', '2018', '2024', '一条贯穿工作与生活的并行支线：用胶片记下路过的老街、站台、餐桌与四季。'],
    ['把日子过慢下来', '2021', '', '成家之后，工作照旧，也开始认真为家人、散步、书店和猫留出时间。']
  ];
  data.acts = acts.map(([title, start, end, summary], i) =>
    ({...L.act(title), start, end, summary, order: (i + 1) * 1024}));

  const scenes = [
    [0, '高三那年', '2009-09', '2010-06'],
    [1, '毕业前的江南与海边', '2014-05', '2014-06'],
    [2, '第一个独立上线的项目', '2016-03', '2016-11']
  ];
  data.scenes = scenes.map(([a, title, start, end], i) =>
    ({...L.scene(data.acts[a].id, title), start, end, order: (i + 1) * 1024}));

  // [actIdx, date, title, happened, felt, later, place, peopleIdx[], tags[], featured, sceneIdx?, onTimelineOverride?]
  const beats = [
    [0, '1998-09-01', '第一次背书包走过梧桐街',
      '开学第一天，我爸推着二八大杠送我到校门口。书包里装着削好的中华铅笔、橡皮，还有我妈塞进去的一个红苹果。',
      '既紧张又神气，一路都在数路边梧桐树的影子。',
      '后来每次在别的城市见到高大的法桐，都会想起那天早上微凉的风。',
      '老家 · 梧桐街', [0, 1], ['童年', '老街'], true],
    [0, '2002-04-12', '河堤上第一次把风筝放起来',
      '红风筝刚离地我就急着收线，差点栽进草坪。我妈在后头大喊，线要趁着风慢慢松。',
      '手心勒出红印子，但仰头看见风筝越飞越高，开心得直跳。',
      '', '老家 · 城南河堤', [0], ['童年', '春天'], false],
    [0, '2005-09-10', '初中开始自己骑车上学',
      '第一周总担心迟到，每天比闹钟早醒十分钟。出门前我爸总要捏一捏车胎气够不够。',
      '第一次觉得自己算个大人了。',
      '', '老家 · 人民路', [1], ['校园'], false],
    [0, '2007-09-18', '和周舟成了高中同桌',
      '刚分班没几天我忘带直尺，周舟二话不说把塑料尺从中间掰断，说一人用半边。',
      '两个人对着那两截歪歪扭扭的尺子憋笑憋了一整节课。',
      '那半截尺子我留到高中毕业，后来搬家才弄丢。',
      '市一中 · 高一三班', [3], ['校园', '青春'], true],
    [0, '2008-10-24', '秋天的银杏枝头结满白果',
      '体育课解散后和周舟在操场边捡银杏叶夹进语文课本，抬头看见一树金黄透亮的叶子。',
      '课本合上以后，整个冬天翻开都有一股淡淡的草木味。',
      '', '市一中 · 操场北侧', [3], ['校园', '秋天'], false],
    [0, '2009-11-19', '陈老师合上卷子让我先睡够',
      '晚自习后抱着一沓模拟卷去办公室问阅读理解，她看我眼皮直打架，直接把卷子收起来，让我回寝室早点睡。',
      '走出办公室时走廊很静，突然没那么怕一模了。',
      '现在加班太晚的时候，偶尔还是会想起陈老师那句「先把觉睡好」。',
      '市一中 · 语文教研室', [8], ['校园', '高三'], true, 0, false],
    [0, '2010-06-08', '走出高考考场的那两瓶水',
      '英语铃声响完人潮涌出校门，我爸站在马路对面树荫里，手里攥着两瓶微凉的矿泉水。他没问考得怎么样，只问晚上想吃什么。',
      '紧绷了一整年的弦突然松下来，阳光晃得眼睛有点酸。',
      '那天晚上回家吃了顿热腾腾的牛肉面，是我记忆里最踏实的一餐。',
      '市一中门口', [1], ['高考', '回家'], true, 0],

    [1, '2010-09-02', '第一次坐火车去武汉报到',
      '拎着鼓鼓囊囊的行李箱在站台排队，绿色车厢和动车停在相邻股道。车窗外田野一格一格往后退。',
      '既舍不得家里，又忍不住期待真正独立的新生活。',
      '', '火车站站台', [], ['火车', '出发'], true],
    [1, '2010-09-03', '搬进大学 407 宿舍',
      '何骁帮我把大箱子抬上四楼。第一晚我忘了买台灯，他把自己的挪到两张书桌正中间，两人分着用。',
      '风扇吱呀转了一整夜，四个陌生人聊到凌晨两点。',
      '', '武汉 · 桂园四舍', [4], ['校园', '宿舍'], false],
    [1, '2012-03-24', '樱花季挤过校门口的斑马线',
      '周末和周舟、叶弥去东湖边看花，校门口全是扛着相机的学生，绿灯一亮人群浩浩荡荡涌过马路。',
      '叶弥举起胶片机抓拍了前面一排背影，说十年后再看肯定特别有味道。',
      '果然，十几年过去，画面里的卫衣和双肩包一眼就把人拉回二十岁。',
      '武汉 · 校门路口', [3, 5], ['校园', '青春', '胶片'], true],
    [1, '2013-04-16', '在图书馆靠窗长桌泡完一个春天',
      '为了准备考研和秋招，每天早上七点半来占三楼阅览室靠窗的位置，抬头就能看见整排亮堂堂的木桌。',
      '安静翻书的沙沙声特别治愈焦虑。',
      '', '武汉 · 图书馆阅览室', [], ['校园'], false],
    [1, '2014-05-22', '毕业前的鼓浪屿海风与红砖房',
      '答辩刚结束，和周舟、叶弥凑了一趟毕业旅行。下午站在鼓浪屿沙滩边吹海风，远处红砖老房子藏在棕榈树里。',
      '谁也没提分别，但每个人都比平时拍了更多照片。',
      '后来大家散落在不同城市，这张海边合照一直摆在我书桌最前面。',
      '厦门 · 鼓浪屿', [3, 5], ['旅行', '青春'], true, 1],
    [1, '2014-05-26', '苏州平江路的垂柳与摇橹船',
      '回程绕道苏州，沿着平江路慢悠悠走了一下午。石桥下老船夫摇着木船经过，垂柳几乎拂到水面。',
      '第一次真正体会到「慢一点也没关系」。',
      '', '苏州 · 平江路', [], ['旅行', '老街'], false, 1],
    [1, '2014-06-02', '西湖傍晚的手摇船与金色水面',
      '赶在回校领毕业证前去杭州看了一眼西湖。太阳快落山时，湖面安静得像铺了一层碎金。',
      '坐在岸边看着两艘空船随波轻晃，心里悄悄告别了学生时代。',
      '', '杭州 · 西湖', [], ['旅行', '日落'], true, 1],

    [2, '2014-08-11', '租下上海第一间朝西小屋',
      '屋里只有一张床、一张书桌和扇能看见梧桐树的旧窗。唐澄下班拎来两只马克杯，我们在窗边喝了口温水。',
      '虽然不大，但关上门的那一刻，觉得自己在这座城市有了落脚处。',
      '', '上海 · 静安老小区', [6], ['老街', '落脚'], true],
    [2, '2016-05-14', '项目熬夜后在夜市吃顿热宵夜',
      '改完最后一轮线上问题已经十点半，和唐澄溜达去老街夜市，在暖黄灯光的小摊前买了热腾腾的小吃。',
      '嘴里烫得直哈气，一整周的疲惫居然瞬间消了一半。',
      '', '上海 · 夜市街口', [6], ['一顿饭', '夜色'], false, 2],
    [2, '2016-11-04', '第一个独立项目顺利交出去',
      '上线确认无误后，我和唐澄在公司楼下各点了一碗大块牛肉面，葱花撒得满满的，我终于敢把手机扣在桌上。',
      '端起碗喝下第一口热汤时，眼眶居然有点发热。',
      '那天之后我真正相信，踏实把每一件小事做好，时间会给答案。',
      '上海 · 静安寺附近', [6], ['一顿饭', '成长'], true, 2],
    [2, '2019-01-28', '除夕前夜自己煮好一碗阳春汤饺',
      '那年项目收尾晚了一天没赶上早班车，给妈妈打了两次视频问调汤底要放多少酱油和香葱。',
      '水汽扑在镜片上，虽然是一个人吃，但咬开饺子馅还是觉得很暖。',
      '第二天一早坐头班高铁回了家。',
      '上海 · 出租屋', [0], ['一顿饭', '回家'], false],
    [2, '2020-12-08', '坐上复兴号去邻市看老朋友',
      '请了一天年假，清晨站在北京西站 18 站台等 G 字头列车。阳光斜斜铺在站台黄色安全线上。',
      '高铁把原本十几个小时的距离缩成一顿午饭的工夫。',
      '', '北京西站 · 18 站台', [], ['火车', '重逢'], false, null, true],

    [3, '2018-10-15', '重启胶片相机的第一卷：梧桐街午后',
      '叶弥寄来两卷过期胶片，周末重新背起相机在老城区溜达，拍下法桐树影下骑车经过的背影和红瓦坡顶。',
      '按下机械快门的清脆「咔哒」声，让散步多了一种仪式感。',
      '这一拍就坚持了六年，成了我记录城市最喜欢的方式。',
      '上海 · 南京西路一带', [5], ['胶片', '老街'], true],
    [3, '2020-09-24', '傍晚走过亮起灯的三联韬奋书店',
      '出差北京忙完已经暮色四合，绕路去三联书店逛了一圈。门口暖黄的灯光亮着，骑车路过的行人拉出长影。',
      '在书架间待了一个小时，买了一本旧版城市建筑随笔带回去送给苏念。',
      '也是那天起，我和苏念约好每到一座城市都要逛一家独立书店。',
      '北京 · 东城区三联书店', [2], ['胶片', '书店'], true],
    [3, '2023-05-16', '在安静的阅览室拍下一卷光影',
      '陪苏念查资料，顺手在二层回廊拍下满屋埋头读书的人。午后的斜阳穿过高窗，落在整排原木书桌上。',
      '城市再快，总有些地方还保留着纸张翻动的节奏。',
      '', '北京 · 图书馆南馆', [2], ['胶片', '书店'], false],

    [4, '2022-10-22', '领证那天在街口吃了碗热汤面',
      '从民政局出来已经过了午饭点，我和苏念牵着走到路口小馆，各点了一碗牛肉面，拍照发进家庭群。',
      '没有宏大仪式，但对坐着挑葱花的样子，就是我心里婚姻最好的模样。',
      '', '上海 · 静安区', [2], ['一顿饭', '成家'], true],
    [4, '2022-11-18', '深秋梧桐路上捡回小橘猫「橘子」',
      '傍晚散步时一只小橘猫蹲在铺满落叶的路中间，冲我们喵了一声就不走了。苏念蹲下来摸了摸它的头，决定带它回家。',
      '一路裹在围巾里，轻得像一团会发热的毛线球。',
      '现在它已经成了家里最霸道的成员，每天准时巡视阳台。',
      '家门口 · 梧桐小路', [2, 9], ['毛孩子', '秋天'], true],
    [4, '2023-04-09', '陪我爸去医院复查的那个上午',
      '挂完号离叫号还有一小时，陪他下楼买了热豆浆。他一路念叨下回应该自己带保温杯，其实检查结果一切平稳。',
      '突然发现他走路慢了许多，以后要多抽空陪他吃顿家常饭。',
      '', '市中心医院', [1], ['回家', '亲人'], true],
    [4, '2024-03-19', '周末在顾桥的街角书店喝茶聊旧事',
      '下着小雨的周六下午，和苏念钻进顾桥的书店避雨。他顺手泡了一壶新到的乌龙茶，我们翻着刚洗出来的胶片照片聊到天黑。',
      '外头车灯在湿润的路面上拉成长线，屋里暖烘烘的。',
      '', '顾桥的街角书店', [2, 7], ['书店', '胶片', '雨天'], true]
  ];

  data.beats = beats.map(([a, date, title, happened, felt, later, place, ppl, tags, featured, s, onTl], i) => {
    const b = {
      ...L.beat(happened, data.acts[a].id, s != null ? data.scenes[s].id : null),
      title, date, place,
      story: {happened, felt: felt || '', later: later || ''},
      people: ppl.map(idx => data.persons[idx].id),
      tags, featured, order: (i + 1) * 1024
    };
    if (typeof onTl === 'boolean') b.onTimeline = onTl;
    return b;
  });

  // 4 条收件箱待归位瞬间（覆盖：明确日期建议投递 / 跨幕边界年份 2014 / 无日期待补记，供直接体验底部迷你时间轴投递箱！）
  const inboxSeed = [
    ['2012-09-01', '大三开学前妈妈塞进包里的煮鸡蛋',
      '绿皮车晃了一整晚，早上剥开鸡蛋居然还带着家里的味道。下铺的大叔教我把行李箱卡在桌腿边睡更踏实。',
      '武汉站', [0], ['火车', '回家'], 'quick'],
    ['2014-07-05', '毕业搬家打包寄走的两大箱旧书',
      '站在空荡荡的 407 宿舍，把大学四年的专业书和社团合照装进纸箱，邮单上第一次写下上海的新地址。',
      '武汉 · 桂园四舍', [], ['青春', '出发'], 'quick'],
    ['2023-11-12', '带橘子去阳台看今年第一场大风',
      '它隔着玻璃窗追着飘过的梧桐叶扑了半小时，最后累得四仰八叉睡在我腿上。',
      '家里阳台', [9], ['毛孩子'], 'quick'],
    ['', '抽屉深处翻出一枚没舍得贴的纪念邮票',
      '夹在旧日记本里很多年了，背面铅笔写着一行小字，回头得仔细想想是哪一年买下的。',
      '', [], ['旧物'], 'quick']
  ];
  for (const [date, title, happened, place, ppl, tags, src] of inboxSeed) {
    data.beats.push({
      ...L.beat(happened, null, null, src),
      title, date, place,
      people: ppl.map(idx => data.persons[idx].id),
      tags
    });
  }

  const blobs = new Map();
  async function embeddedPhoto(name, uri) {
    const [header, encoded] = uri.split(',');
    const type = header.slice(5, header.indexOf(';'));
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const blob = new Blob([bytes], {type});
    const hash = await L.sha(blob);
    blobs.set(hash, blob);
    return L.media(name, 'photo', hash, hash, type);
  }
  async function localPhoto(name, relPath) {
    try {
      const res = await fetch(relPath, {cache: 'no-cache'});
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob.size) return null;
      const hash = await L.sha(blob);
      blobs.set(hash, blob);
      return L.media(name, 'photo', hash, hash, blob.type || 'image/jpeg');
    } catch {
      return null;
    }
  }

  // 30 张实拍 + 剧情生活图（30 条瞬间一一对应、零复用，横屏 / 竖屏混排，全部为本地文件，零外链）
  const localPhotos = [
    ['第一次背书包走过梧桐街', '梧桐树影下的老街红瓦', true, 'demo-assets/cn/scene-alley.jpg'],
    ['河堤上第一次把风筝放起来', '河堤春风里的红风筝', true, 'demo-assets/cn/scene-kite.jpg'],
    ['初中开始自己骑车上学', '老家楼前爸爸捏车胎的清晨', true, 'demo-assets/cn/scene-school-bike.jpg'],
    ['和周舟成了高中同桌', '高一课桌上的两截透明塑料尺', true, 'demo-assets/cn/scene-half-ruler.jpg'],
    ['秋天的银杏枝头结满白果', '秋阳下的银杏与白果', true, 'demo-assets/cn/scene-autumn.jpg'],
    ['陈老师合上卷子让我先睡够', '晚自习后暖灯下的语文教研室', true, 'demo-assets/cn/scene-teacher-exam.jpg'],
    ['走出高考考场的那两瓶水', '六月树荫下爸爸递来的两瓶矿泉水', true, 'demo-assets/cn/scene-gaokao.jpg'],
    ['第一次坐火车去武汉报到', '站台上的动车与绿皮车（竖屏）', true, 'demo-assets/cn/scene-train.jpg'],
    ['搬进大学 407 宿舍', '407 宿舍亮起的第一盏台灯', true, 'demo-assets/cn/scene-dorm.jpg'],
    ['樱花季挤过校门口的斑马线', '2012 年校门路口的人群', true, 'demo-assets/cn/scene-campus.jpg'],
    ['在图书馆靠窗长桌泡完一个春天', '阳光洒满的木质阅览室', true, 'demo-assets/cn/scene-library.jpg'],
    ['毕业前的鼓浪屿海风与红砖房', '鼓浪屿金色沙滩与红砖洋房', true, 'demo-assets/cn/scene-coast.jpg'],
    ['苏州平江路的垂柳与摇橹船', '平江路石桥与摇橹船', true, 'demo-assets/cn/scene-rain.jpg'],
    ['西湖傍晚的手摇船与金色水面', '西湖暮色手摇船', true, 'demo-assets/cn/scene-sunset.jpg'],
    ['租下上海第一间朝西小屋', '夕阳斜照进朝西小屋的木窗与马克杯', true, 'demo-assets/cn/scene-room.jpg'],
    ['项目熬夜后在夜市吃顿热宵夜', '暖黄灯光下的夜市小吃摊', true, 'demo-assets/cn/scene-nightmkt.jpg'],
    ['第一个独立项目顺利交出去', '上线后楼下那碗葱花牛肉面', true, 'demo-assets/cn/scene-noodles.jpg'],
    ['除夕前夜自己煮好一碗阳春汤饺', '热气腾腾的一碗阳春汤饺', true, 'demo-assets/cn/scene-dumplings.jpg'],
    ['坐上复兴号去邻市看老朋友', '北京西站 18 站台的复兴号', true, 'demo-assets/cn/scene-hsr.jpg'],
    ['重启胶片相机的第一卷：梧桐街午后', '法桐树影与老洋房红瓦的胶片午后', true, 'demo-assets/cn/scene-film-shanghai.jpg'],
    ['傍晚走过亮起灯的三联韬奋书店', '暮色里亮起暖灯的三联韬奋书店', true, 'demo-assets/cn/scene-bookstore.jpg'],
    ['在安静的阅览室拍下一卷光影', '二层回廊俯拍的阳光原木阅览室', true, 'demo-assets/cn/scene-reading-balcony.jpg'],
    ['领证那天在街口吃了碗热汤面', '领证午后街口小馆的两碗牛肉面', true, 'demo-assets/cn/scene-wedding-noodles.jpg'],
    ['深秋梧桐路上捡回小橘猫「橘子」', '落叶路中间抬头看人的小橘猫（竖屏）', true, 'demo-assets/cn/scene-cat.jpg'],
    ['陪我爸去医院复查的那个上午', '医院楼下爸爸手里那杯热豆浆（竖屏）', true, 'demo-assets/cn/scene-hospital-soymilk.jpg'],
    ['周末在顾桥的街角书店喝茶聊旧事', '雨天书店木桌上的乌龙茶与胶片照片', true, 'demo-assets/cn/scene-guqiao-tea.jpg'],
    ['大三开学前妈妈塞进包里的煮鸡蛋', '绿皮车卧铺小桌上的煮鸡蛋与书包', true, 'demo-assets/cn/scene-train-egg.jpg'],
    ['毕业搬家打包寄走的两大箱旧书', '407 宿舍空地上的两大箱旧书', true, 'demo-assets/cn/scene-dorm-book-boxes.jpg'],
    ['带橘子去阳台看今年第一场大风', '玻璃阳台隔窗扑梧桐叶的橘子（竖屏）', true, 'demo-assets/cn/scene-cat-balcony.jpg'],
    ['抽屉深处翻出一枚没舍得贴的纪念邮票', '夹在旧日记本里的那枚纪念邮票', true, 'demo-assets/cn/scene-keepsake-stamp.jpg'],
  ];
  for (const [title, caption, visible, relPath] of localPhotos) {
    const beat = data.beats.find(b => b.title === title);
    if (!beat) continue;
    const ref = await localPhoto(caption + '.jpg', relPath);
    if (ref) beat.media.push({...ref, caption, visible});
  }

  // 全部 10 位人物自然生活照头像（零纯色影楼肖像）
  const embeddedPortraits = {
    '林真':
      'data:image/webp;base64,UklGRmAPAABXRUJQVlA4IFQPAADwSwCdASqgAKAAPnkwlEYkoyIhLhNO+JAPCWMAwkJbXP7PZxfW7tOOSCzsh+nvcYN7Xgq8T8WvSiJgcdtfsEvi5cn7VV4Wc3wJgLi+Swd5lQ8BkNs2x/IkV+Yf4uVRfXXiC601BHQfVH1d1IPEG96CvOOQx8KAZ4vzQRXSjl5B26yUvE3S9vmWD+rVX0WXoirH2BR7VTEf+CM9owz5I7yS2KVCFxRlT1xE72Vb13sfdCn8GN/GAfjlil4pJcKznBjWsU7OjbNC9PT5LiVjStHneq8FRLfONWaG7eLlrpxjPO+Yd9jMn4IQYl3HErmQ84rVD82ltc2SoijJVOiQRNKqKOg+osVxTXMxTAj7bSqvhjzVIJLPwu+p86bgeYcGlOgMz7SeukjTwB7fAJpDQ92ryZagl+kgyKBcbchTtv5hAPATN16bF9fPOUUbyDxGKnI4n4i5nFVlpEppVuNjjrLJqUbqPVDqWtM23Gv4Yl8Vk5lUff5OkBEuSYSO0kdeVYms0fPF2/t8lehOwjRYCLJ4f8zXZbXZ7j6cV8GXXSvgMcIyJPaGDjn0Mwt+J7C0q69PHOGAA5PVRNt1W0bSdbVSCyBXXPtZ0RfoOfmEPfmA+7uYfU5I59C3olTDzaspP8TW4DhByCkF2HuqvFeiR6tSluvhhZZ1z648Crlf89CT6xLbVm4YccwgnUeipX8v/KUYj50fcrKCy5uHqHwMaFCOkjl0rrwMD8nQzbmtldY7yIEFKlWaJF9SAweaZo3RWqHAA6ao9wyM3gg2r5AJ4qGJZXCGdh+t40E4Lx4RV45jL1vo2w33vj6AAP7qJ3FwY4ZyxZoemOv/rw5okd5cAr1qIRj8JvZpNx2Mz2V12w3tQpWNkcgyjO06apcNpbtprh+sVeC2+mMXSf5CtZhnIVj4fYr5fJewoy1fmSjU8M7yFbbWPYiwcSJ1KzVuAwM/oASHd0PRBYIDldhL6GXYEsZt/GJYzNyTSXUX/N22nPpSiq7uRNynuoKFEus3Q0EKb+1QrxOJ1ByMMiqsVIVpVC1Aj8uw3oOeBJ4SP+cvabWa2zRL5fNKqPhzMbraIzfVXrjA5N7YKyKC1giiObpXYNsmvVIQoGfGFgiE8yfY5kXpSPtRoQAxMZxvPScGpGTqO8i4u3kfKA8xKmmuH1uluovrp5Uyi7Xe7M8ysx29Cz0yv6wuRHRft1B2Sabcveii+lfyPTmNQOxbqmK8VORE98EebQxaDzHzY14+MaIXprJzxhjah5sufwrCZYEsI7nW9ySMsdpxbcmS0azfUM8tW9wZm/JwkkZaP1bLEo+qD7SEh47VcbAudWlRuiX2UW9Oe7MuqPn/5FcPKzGt0oNRZiXt63yeZKLxGXDERoogBllOu+K7oj9D9p9vq0Y5iYBxoCkpbMYQnCI23PSm4ViMoCAVXXf9/MmSXCQCj8+K6dJ//QH68+wXelCXyURO4iESNC2Y25pwXAAfd8mLmrf0sWTGzQ5Q032KRE0o+rEyKaSdrUykkzh8VCNF+nzZy/WrHgS4ZoE0oQMYChXVGCE0TyNy8cJuREkaEn1UkSYKHG5Cf+IF+igzkIkMgeFv5gZx1OE+YuNJyLQ6e3Z7/RwkS0UlEEtu0ATzzApOedfgZQM4iBvdAPzALKLPapOedd2ZY0Qzqj1bk/Kt4OnyMHjLj7MdHemYK6N5SiCBo8z31fUVXzF0xj5uogChhQE8Op7I3eYk9/vVhanCe4WGts9pH7Mrv7j+vgdYhWbkYj5/cbb3WI1S/1BqVGFdrwArg9yPpE68xaoq1ExwwBFWZPek37zLxXe7D1Etk7xlw9lieZm4x3hx9YaJuW2XwmOiSbXvsHGsoxOBBbGiRHC7DiUp5Z3s5QJuUEWttdQ2yYrCLWcKczaXSjhuF69UjfFS+f6Vkbxjl2TyNFk9RqxqqVi9uNLoWYa6Am29gZUqhoIra3ZushhbS12wPSTvjlZ0zKOEeawiMXLHvH672ZhWn/C9FTfqigYNLIOlotNJt/E1njxBhu7E5EyLq+cxXb/sZJ7HAHw/cJA4tBYBKVUk1+ZA/dwYq3kJAyRpwrUl+PJhSpugxg6DKKzy64ItEesEgPdxN7a6Qt6kwdFpXHxJ01rsCo2pHS4mW9c+v3Jh/yv86TZENqj4vOsfujsCTaWoAN1lWeukAymiI25xg0bZ4Y5BAuQhUeZeARh2ea9O5rqbJ8eqLZtN3EG+raos3KBdlzR/XFAa10+/G4eTdt2l8u47yMARSz/rsNEuOy/b8av7ZAopQlknHe7wK8JamZ9MsSjz2VypD76Uv3nJZ3MP4BTU+JCjY15CxFJf2Bf3h8p3RnnyBBHFsEO+ZAtCTQVocEwRMQVVMvY/N5IiQvpWda8HlkztHGjWuW6j3qbK0c0ExDyrrV8/jT+NLMzkDjyU2dbkrctaakp+WVAppWfpHFDTJnN8Lc2WDTq/r9IFUEl/pzWWXHs02y1owOxzntdg8Mk2uDMsiUT7kBHKvgY2Yp8ZVFSOIfjWTTlP6aLBvIMfuW1vT4aThqtpl7WKBNbFV5P5W8fvBI5y9D35uoCFdD6TjAmY6kR/klufz7nlks+vjkLLI22kqmZRmK/J4YAmBb6BwvL6k+Lzr2RmL9SczMJyaN2V21N3ereo4dqFRXUbAVGmp11EF/P39U99BWvxK4TmiDTTa1D2x/8niPaW2TGtIKdMSBeC5B4mYRrGgzX2ecQsw8zuuUp+N+pF//OYUJMxl6rzDD8tF5mZVp1OTuTz8VbXLz0vu3Gc59FbiUDVT+PhimiJ5XiDRj8r3G2RB+Rpv/p03fRAzkhGX/Q0D+nE8DRNJXI/zsvdQmsYGcyi0bHewnrRs2jUtV95IlbVZi7eYcqqWFsk2y68FImZsk/8kcuXi7TG/EsJkQmtXZPEBynp/odkhc0nL490ja/27KeIHQoirkc89wWNYFrJ7L1OIzod3Sw2JmmBmgezu4gogTrA9N9FURb2EtbR+fSbfn5U5ooYgUEMqdR9JuaeH5JcorAIGtzqBEMaLmn3gnvSFwu3Ta7lkxQSdvKP3zhYiJ98GE7HtFhuoQByIy43nCSDTmqCDtOiUDG0BFr6sIQaZi17aBUmTWb2V2mWPPNlg4ebqYgFrVC81iHJ6QEN+Hi2HIseFls8irwpcqVANKq9/fmtqDq16LnV4YjsKkk+jznMVbwy/c9fe14BKzgVW+ySXVcJ8DOWZmZUPY8f0uZG2vHpQFv2QUEWs/6K18aC9Tbo4ICdf7LOmUVZrUhAmRpbkkobzY4rNUdLKLBq6aYtZKmaB2bmxOEwBTmfFNHfpMODCqIxQBqfYA6A+tG9Pp0teJVmN1DaIBMFwO7J599XTD5T8HGbjfBIbn57VhB32VTNotaeJat17BM95qDgNF/G6KHrDJTwTSFcnLDPguGerUk3oiK5oeMADbxE2oE2/e6kHXT053Hlbhd5rPMRqZCK/oUVJSnoUSfy6V/FJnnJ8JImX4Z6zaH/D2+98ed52z8GFiSFrDQ6Hl+EhNdhTKBnngm16beNR4CQGUJtixab2tHxJ2i/FhWwWuuFyXjsWFUyt7Q8MgY3jSr3+y883wpuyJd+/vknn9qsfMe+GBc3wEyONpAdH5yAwcgBXaxVlCQXZDEWfOYW64GlobXX2+i/YkJvWWe9eC15kTUCEYw1y5im4c9/sKtgRqbQzE8xjxlz4aOnxLpZJOr/FmV1fSTl24nvIT5n7nMf0G8I9IYh8nmi2OXlPHaEy9hmCZZXJwCJhxd16+Elas1WxjAfy+8GoCK//0+fElG1HZn4u/2ZRfZK9m6yrsc1yTisRri7gukIIV9wBgUXSfRKXZdSQ/xVZy7K96LWTgeog/cwjr3VSPcUiNT08dgipTSnB3BI/8c2AQlpkMlQHVUC6qGSNb0N7cZ9iDhbil9mJGWH2+qKMvfaVGSsX4nTkhLDlZVA4s8LeJWTdI2MhARFuIdhRD2ZBYrpM4PcJKLf2ogZE6+PmUouQfIYgjYMQrQuD5PAeBzugUA8E6wRMmZhhAix7xuOUStrJuAv8f2zNV10vhcsiIYUvpX7ldgx5aN7TiN0dVoPV2wwuzWagRdOFXbNn7QGAjh+C8bVbAUnA86bzJI2AxnQtO2dg/cZz3SHCf92hUQP1ZI2MdAJdyYor5ZMupZY7KAhxN3iegQi4nHUAZgxrUoDbCRPm7lp527Kym8ScC2KUEmnDnR73MA4W75F0LY7lwexIv62nedrWghtozUyFwVasI7S6di3HVdGRMvmA2GchgmtxBX56JR10dNrhHrK4IhnSaZ+i62LGzm/pXzBDdCUaSZVNyV8YCyTJ2Gwv18Weiap4sLPjRjsSAc2qRv1y6GTh7nRc+pgOEZCgZv5mPENAmIEiyd1gfVO+C5qroozkYx5pf6VCF5wtAXaDJNwdMScBl4VCKSWQVma5CFKkIsKuOkrhwPCsT0QaphcMIIJG2aVVI3BqdY0aypldoUJHB7bQLOBtmoUcMs6CgRrhRxyVe1LqBLuNt+qeGK+LsdhHtXgISz49EOLzSmXYvK2ZvlhI5xK0T+lvFrD55UnLoYkBnCLHljSVLyvQ/7yrsX+/GI9y9JEdqxLfDIeTcJVuThEeQE+xtWv6dOk1SuBlrHh1RCdclSYV/EpJ1bUDD0Xr0PXvMZXjUblhbNsAC6Z39c7B4mpjVl17hU4cY99n7SUKM1rvdtMK60W2Jvwg4RrENXAxsffDFdgg5flA1sURKCpSSJnMH8d0RdnuNys3jgiHLhccziEZ26/7R4KQ/GUPEoneapf6p0xpkwN2bPqPTvSaDbZHZ/ZIcws9Z4xrxgkCJo/CaEtpMzDJZDZHBSiqUhuF3Xuhch+1H+tObAWYSSkG3nqdG7MIEs0DIxt6pQI6+15zQ9icwJfER9Rbzofdj1BfDj6alqiscqkp7pEbPL1HbDpfp7zfdPZeHd5KQ+R2xbOtUPWOasAa0pUHPivef/hJy8yQjDmU9XaNbL5wQefbHuxa7Mu4sVhJCT3HDndxMFlb+WUCm1BpOnNY2wyQx/IiapJX3gtzcdXsWgXGO+o0ez1g8u4joGnZJjq6tXtbA+B6/txN8HYVTatyNg2IUMcyYxpPkV+8XJ3Yd3UJQV5lYiwWxSp2SrFz5HAozh+D7RMj+t7vf1j1FU3ALjd+wXxggaw2jShYw6HJgf+1+FMNB3NVGdwr7cen0EsXcWirBWjcAA='
  };
  const localPortraits = {
    '苏建国': 'demo-assets/cn/avatar-sujianguo.jpg',
    '苏念': 'demo-assets/cn/avatar-sunian.jpg',
    '周舟': 'demo-assets/cn/avatar-zhouzhou.jpg',
    '何骁': 'demo-assets/cn/avatar-hexiao.jpg',
    '叶弥': 'demo-assets/cn/avatar-yemi.jpg',
    '唐澄': 'demo-assets/cn/avatar-tangcheng.jpg',
    '顾桥': 'demo-assets/cn/avatar-guqiao.jpg',
    '陈慧': 'demo-assets/cn/avatar-chenhui.jpg',
    '橘子': 'demo-assets/cn/scene-cat.jpg'
  };
  for (const person of data.persons) {
    if (embeddedPortraits[person.name]) {
      person.avatar = await embeddedPhoto(person.name + '.webp', embeddedPortraits[person.name]);
    } else if (localPortraits[person.name]) {
      const ref = await localPhoto(person.name + '.jpg', localPortraits[person.name]);
      if (!ref) throw new Error('虚构示例头像读取失败：' + person.name + '。请通过启动脚本打开后重试。');
      person.avatar = ref;
    }
  }
  return {data, blobs};
};
