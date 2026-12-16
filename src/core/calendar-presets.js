// 全球现代国家日历与节假日数据库 (基于 Nager.Date 开源 API 及内置离线预设)

export const POPULAR_COUNTRIES = [
  { code: 'CN', name: '中国', en: 'China', era: '', weekdays: ['一', '二', '三', '四', '五', '六', '日'] },
  { code: 'JP', name: '日本', en: 'Japan', era: '令和', weekdays: ['月', '火', '水', '木', '金', '土', '日'] },
  { code: 'US', name: '美国', en: 'United States', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'GB', name: '英国', en: 'United Kingdom', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'KR', name: '韩国', en: 'South Korea', era: '', weekdays: ['월', '화', '수', '목', '금', '토', '일'] },
  { code: 'FR', name: '法国', en: 'France', era: '', weekdays: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] },
  { code: 'DE', name: '德国', en: 'Germany', era: '', weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] },
  { code: 'RU', name: '俄罗斯', en: 'Russia', era: '', weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] },
  { code: 'IT', name: '意大利', en: 'Italy', era: '', weekdays: ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'] },
  { code: 'CA', name: '加拿大', en: 'Canada', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'AU', name: '澳大利亚', en: 'Australia', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'ES', name: '西班牙', en: 'Spain', era: '', weekdays: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] },
  { code: 'BR', name: '巴西', en: 'Brazil', era: '', weekdays: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] },
  { code: 'NL', name: '荷兰', en: 'Netherlands', era: '', weekdays: ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'] },
  { code: 'CH', name: '瑞士', en: 'Switzerland', era: '', weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] },
  { code: 'SE', name: '瑞典', en: 'Sweden', era: '', weekdays: ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'] },
  { code: 'SG', name: '新加坡', en: 'Singapore', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'HK', name: '中国香港', en: 'Hong Kong', era: '', weekdays: ['一', '二', '三', '四', '五', '六', '日'] },
  { code: 'TW', name: '中国台湾', en: 'Taiwan', era: '', weekdays: ['一', '二', '三', '四', '五', '六', '日'] },
  { code: 'TH', name: '泰国', en: 'Thailand', era: '佛历', weekdays: ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'] },
  { code: 'VN', name: '越南', en: 'Vietnam', era: '', weekdays: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] },
  { code: 'EG', name: '埃及', en: 'Egypt', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'GR', name: '希腊', en: 'Greece', era: '', weekdays: ['Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ', 'Κυρ'] },
  { code: 'IE', name: '爱尔兰', en: 'Ireland', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'NZ', name: '新西兰', en: 'New Zealand', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'IN', name: '印度', en: 'India', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'MY', name: '马来西亚', en: 'Malaysia', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'AE', name: '阿联酋', en: 'United Arab Emirates', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'SA', name: '沙特阿拉伯', en: 'Saudi Arabia', era: '', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  { code: 'IL', name: '以色列', en: 'Israel', era: '', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
];

export const ALL_NAGER_COUNTRIES = (() => {
  const list = [...POPULAR_COUNTRIES];
  const seen = new Set(list.map(c => c.code));
  const extraMeta = (typeof WORLD_COUNTRIES_META !== 'undefined' && Array.isArray(WORLD_COUNTRIES_META))
    ? WORLD_COUNTRIES_META
    : [];
  for (const [code, name, en] of extraMeta) {
    if (!code || seen.has(code)) continue;
    seen.add(code);
    list.push({ code, name: name || code, en: en || code });
  }
  return list;
})();

const GLOBAL_OBSERVANCES = [
  { id: 'global-valentine', name: '情人节 (Valentine\'s Day)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
  { id: 'global-womens', name: '国际妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
  { id: 'global-april-fools', name: '愚人节', type: 'festival', month: 4, day: 1, days: 1, note: '' },
  { id: 'global-earth-day', name: '世界地球日', type: 'festival', month: 4, day: 22, days: 1, note: '' },
  { id: 'global-mothers', name: '母亲节', type: 'festival', month: 5, day: 10, days: 1, note: '' },
  { id: 'global-children', name: '国际儿童节', type: 'festival', month: 6, day: 1, days: 1, note: '' },
  { id: 'global-fathers', name: '父亲节', type: 'festival', month: 6, day: 21, days: 1, note: '' },
  { id: 'global-halloween', name: '万圣夜 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
  { id: 'global-xmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '' },
  { id: 'global-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
];

export const BUILTIN_COUNTRY_HOLIDAYS = {
  CN: [
    { id: 'cn-new-year', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '新年第一天' },
    { id: 'cn-laba', name: '腊八节', type: 'festival', month: 1, day: 18, days: 1, note: '腊八粥' },
    { id: 'cn-little-ny', name: '小年', type: 'festival', month: 2, day: 2, days: 1, note: '祭灶扫尘' },
    { id: 'cn-spring-eve', name: '除夕', type: 'festival', month: 2, day: 9, days: 1, note: '年夜饭与守岁' },
    { id: 'cn-spring-festival', name: '春节', type: 'festival', month: 2, day: 10, days: 3, note: '农历新年' },
    { id: 'cn-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '玫瑰与约会' },
    { id: 'cn-lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '上元赏灯、猜灯谜' },
    { id: 'cn-womens-day', name: '妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
    { id: 'cn-arbor', name: '植树节', type: 'festival', month: 3, day: 12, days: 1, note: '' },
    { id: 'cn-white-day', name: '白色情人节', type: 'festival', month: 3, day: 14, days: 1, note: '回礼之日' },
    { id: 'cn-april-fools', name: '愚人节', type: 'festival', month: 4, day: 1, days: 1, note: '善意玩笑' },
    { id: 'cn-qingming', name: '清明节', type: 'festival', month: 4, day: 4, days: 1, note: '春祭踏青' },
    { id: 'cn-labor-day', name: '劳动节', type: 'festival', month: 5, day: 1, days: 3, note: '五一假期' },
    { id: 'cn-youth-day', name: '青年节', type: 'festival', month: 5, day: 4, days: 1, note: '' },
    { id: 'cn-mothers-day', name: '母亲节', type: 'festival', month: 5, day: 11, days: 1, note: '' },
    { id: 'cn-520', name: '520网络情人节', type: 'festival', month: 5, day: 20, days: 1, note: '表白日' },
    { id: 'cn-childrens-day', name: '儿童节', type: 'festival', month: 6, day: 1, days: 1, note: '' },
    { id: 'cn-dragon-boat', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '龙舟与粽子' },
    { id: 'cn-fathers-day', name: '父亲节', type: 'festival', month: 6, day: 15, days: 1, note: '' },
    { id: 'cn-army-day', name: '建军节', type: 'festival', month: 8, day: 1, days: 1, note: '' },
    { id: 'cn-qixi', name: '七夕节', type: 'festival', month: 8, day: 10, days: 1, note: '乞巧祈愿' },
    { id: 'cn-zhongyuan', name: '中元节', type: 'festival', month: 8, day: 18, days: 1, note: '河灯寄思' },
    { id: 'cn-teachers-day', name: '教师节', type: 'festival', month: 9, day: 10, days: 1, note: '' },
    { id: 'cn-mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 1, note: '团圆望月、食月饼' },
    { id: 'cn-national-day', name: '国庆节', type: 'festival', month: 10, day: 1, days: 3, note: '国庆长假' },
    { id: 'cn-chongyang', name: '重阳节', type: 'festival', month: 10, day: 11, days: 1, note: '登高赏菊' },
    { id: 'cn-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '南瓜灯与变装' },
    { id: 'cn-1111', name: '双十一', type: 'festival', month: 11, day: 11, days: 1, note: '购物节' },
    { id: 'cn-thanksgiving', name: '感恩节', type: 'festival', month: 11, day: 27, days: 1, note: '' },
    { id: 'cn-dongzhi', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '冬至大如年' },
    { id: 'cn-xmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'cn-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'cn-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '零点倒数' },
  ],
  HK: [
    { id: 'hk-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'hk-cny', name: '农历新年', type: 'festival', month: 2, day: 10, days: 3, note: '花市与逗利是' },
    { id: 'hk-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'hk-lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '彩灯会' },
    { id: 'hk-easter', name: '复活节连假', type: 'festival', month: 4, day: 3, days: 4, note: '耶稣受难节至复活节星期一' },
    { id: 'hk-qingming', name: '清明节', type: 'festival', month: 4, day: 4, days: 1, note: '' },
    { id: 'hk-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'hk-buddha', name: '佛诞', type: 'festival', month: 5, day: 15, days: 1, note: '浴佛与长洲太平清醮' },
    { id: 'hk-dragon', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '国际龙舟赛' },
    { id: 'hk-hksar', name: '香港特别行政区成立纪念日', type: 'festival', month: 7, day: 1, days: 1, note: '' },
    { id: 'hk-mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 2, note: '大坑舞火龙、维园彩灯' },
    { id: 'hk-national', name: '国庆节', type: 'festival', month: 10, day: 1, days: 1, note: '维港烟花' },
    { id: 'hk-chongyang', name: '重阳节', type: 'festival', month: 10, day: 11, days: 1, note: '' },
    { id: 'hk-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '兰桂坊狂欢' },
    { id: 'hk-dongzhi', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '做冬团圆' },
    { id: 'hk-xmas', name: '圣诞节与节礼日', type: 'festival', month: 12, day: 25, days: 2, note: '维港灯饰' },
    { id: 'hk-nye', name: '跨年倒数', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  TW: [
    { id: 'tw-ny', name: '元旦 / 开国纪念日', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'tw-cny', name: '农历春节', type: 'festival', month: 2, day: 9, days: 5, note: '除夕围炉至初四' },
    { id: 'tw-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'tw-lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '平溪天灯与灯会' },
    { id: 'tw-228', name: '和平纪念日', type: 'festival', month: 2, day: 28, days: 1, note: '' },
    { id: 'tw-children', name: '儿童节', type: 'festival', month: 4, day: 4, days: 1, note: '' },
    { id: 'tw-qingming', name: '清明节', type: 'festival', month: 4, day: 5, days: 1, note: '' },
    { id: 'tw-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'tw-mothers', name: '母亲节', type: 'festival', month: 5, day: 11, days: 1, note: '' },
    { id: 'tw-dragon', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '划龙舟、立蛋' },
    { id: 'tw-fathers', name: '父亲节', type: 'festival', month: 8, day: 8, days: 1, note: '八八节' },
    { id: 'tw-qixi', name: '七夕情人节', type: 'festival', month: 8, day: 10, days: 1, note: '' },
    { id: 'tw-mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 1, note: '赏月烤肉吃柚子' },
    { id: 'tw-teachers', name: '教师节', type: 'festival', month: 9, day: 28, days: 1, note: '' },
    { id: 'tw-double10', name: '双十节', type: 'festival', month: 10, day: 10, days: 1, note: '' },
    { id: 'tw-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'tw-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '101跨年烟火' },
  ],
  JP: [
    { id: 'jp-new-year', name: '元日', type: 'festival', month: 1, day: 1, days: 3, note: '新年初詣、おせち料理' },
    { id: 'jp-coming-of-age', name: '成人の日', type: 'festival', month: 1, day: 12, days: 1, note: '振袖成年礼' },
    { id: 'jp-setsubun', name: '節分', type: 'festival', month: 2, day: 3, days: 1, note: '撒豆驱邪、惠方卷' },
    { id: 'jp-national-founding', name: '建国記念の日', type: 'festival', month: 2, day: 11, days: 1, note: '' },
    { id: 'jp-valentine', name: 'バレンタインデー', type: 'festival', month: 2, day: 14, days: 1, note: '本命/义理巧克力' },
    { id: 'jp-emperors-birthday', name: '天皇誕生日', type: 'festival', month: 2, day: 23, days: 1, note: '' },
    { id: 'jp-hinamatsuri', name: 'ひな祭り', type: 'festival', month: 3, day: 3, days: 1, note: '桃花雏祭、女儿节' },
    { id: 'jp-white-day', name: 'ホワイトデー', type: 'festival', month: 3, day: 14, days: 1, note: '白色情人节回礼' },
    { id: 'jp-spring-equinox', name: '春分の日', type: 'festival', month: 3, day: 20, days: 1, note: '' },
    { id: 'jp-hanami', name: '花見', type: 'festival', month: 4, day: 1, days: 7, note: '春季赏樱野餐' },
    { id: 'jp-showa', name: '昭和の日', type: 'festival', month: 4, day: 29, days: 1, note: '黄金周起' },
    { id: 'jp-constitution', name: '憲法記念日', type: 'festival', month: 5, day: 3, days: 1, note: '黄金周连假' },
    { id: 'jp-greenery', name: 'みどりの日', type: 'festival', month: 5, day: 4, days: 1, note: '黄金周连假' },
    { id: 'jp-children', name: 'こどもの日', type: 'festival', month: 5, day: 5, days: 1, note: '鲤鱼旗、柏饼、菖蒲汤' },
    { id: 'jp-mothers', name: '母の日', type: 'festival', month: 5, day: 11, days: 1, note: '' },
    { id: 'jp-fathers', name: '父の日', type: 'festival', month: 6, day: 15, days: 1, note: '' },
    { id: 'jp-tanabata', name: '七夕祭', type: 'festival', month: 7, day: 7, days: 1, note: '竹枝挂短册祈愿' },
    { id: 'jp-marine-day', name: '海の日', type: 'festival', month: 7, day: 20, days: 1, note: '盛夏海滩季' },
    { id: 'jp-hanabi', name: '花火大会', type: 'festival', month: 8, day: 8, days: 1, note: '浴衣与夏夜花火' },
    { id: 'jp-mountain-day', name: '山の日', type: 'festival', month: 8, day: 11, days: 1, note: '' },
    { id: 'jp-obon', name: 'お盆', type: 'festival', month: 8, day: 13, days: 4, note: '盂兰盆连假、盆踊り' },
    { id: 'jp-tsukimi', name: '十五夜 / お月見', type: 'festival', month: 9, day: 17, days: 1, note: '赏月团子与芒草' },
    { id: 'jp-respect-aged', name: '敬老の日', type: 'festival', month: 9, day: 21, days: 1, note: '' },
    { id: 'jp-autumn-equinox', name: '秋分の日', type: 'festival', month: 9, day: 23, days: 1, note: '' },
    { id: 'jp-sports-day', name: 'スポーツの日', type: 'festival', month: 10, day: 12, days: 1, note: '运动会' },
    { id: 'jp-halloween', name: 'ハロウィン', type: 'festival', month: 10, day: 31, days: 1, note: '万圣夜变装' },
    { id: 'jp-culture-day', name: '文化の日', type: 'festival', month: 11, day: 3, days: 1, note: '学园祭与文化祭' },
    { id: 'jp-pocky', name: 'ポッキーの日', type: 'festival', month: 11, day: 11, days: 1, note: '百奇日' },
    { id: 'jp-shichigosan', name: '七五三', type: 'festival', month: 11, day: 15, days: 1, note: '神社少儿祈福' },
    { id: 'jp-labor-thanks', name: '勤労感謝の日', type: 'festival', month: 11, day: 23, days: 1, note: '' },
    { id: 'jp-toji', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '柚子汤与南瓜' },
    { id: 'jp-xmas-eve', name: 'クリスマスイブ', type: 'festival', month: 12, day: 24, days: 1, note: '恋人约会与圣诞蛋糕' },
    { id: 'jp-christmas', name: 'クリスマス', type: 'festival', month: 12, day: 25, days: 1, note: '圣诞节' },
    { id: 'jp-omisoka', name: '大晦日', type: 'festival', month: 12, day: 31, days: 1, note: '跨年荞麦面、除夜之钟' },
  ],
  KR: [
    { id: 'kr-ny', name: '元旦 (신정)', type: 'festival', month: 1, day: 1, days: 1, note: '新年看日出、喝年糕汤' },
    { id: 'kr-seollal', name: '春节 (설날)', type: 'festival', month: 2, day: 9, days: 3, note: '岁拜、韩服与祭祖' },
    { id: 'kr-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'kr-samil', name: '三一节 (삼일절)', type: 'festival', month: 3, day: 1, days: 1, note: '' },
    { id: 'kr-white', name: '白色情人节', type: 'festival', month: 3, day: 14, days: 1, note: '糖果回礼' },
    { id: 'kr-black', name: '黑色情人节', type: 'festival', month: 4, day: 14, days: 1, note: '单身吃炸酱面' },
    { id: 'kr-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'kr-children', name: '儿童节 (어린이날)', type: 'festival', month: 5, day: 5, days: 1, note: '' },
    { id: 'kr-parents', name: '父母节 (어버이날)', type: 'festival', month: 5, day: 8, days: 1, note: '送康乃馨' },
    { id: 'kr-rose', name: '玫瑰节', type: 'festival', month: 5, day: 14, days: 1, note: '' },
    { id: 'kr-teachers', name: '师恩日 (스승의 날)', type: 'festival', month: 5, day: 15, days: 1, note: '' },
    { id: 'kr-buddha', name: '释迦诞辰日 (부처님 오신 날)', type: 'festival', month: 5, day: 15, days: 1, note: '燃灯会' },
    { id: 'kr-memorial', name: '显忠日 (현충일)', type: 'festival', month: 6, day: 6, days: 1, note: '' },
    { id: 'kr-liberation', name: '光复节 (광복절)', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'kr-chuseok', name: '中秋节 (추석)', type: 'festival', month: 9, day: 16, days: 3, note: '松糕、返乡团圆' },
    { id: 'kr-foundation', name: '开天节 (개천절)', type: 'festival', month: 10, day: 3, days: 1, note: '' },
    { id: 'kr-hangul', name: '韩文日 (한글날)', type: 'festival', month: 10, day: 9, days: 1, note: '' },
    { id: 'kr-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'kr-pepero', name: 'Pepero Day (빼빼로데이)', type: 'festival', month: 11, day: 11, days: 1, note: '互赠巧克力棒' },
    { id: 'kr-csat', name: '修能高考日 (수능)', type: 'festival', month: 11, day: 14, days: 1, note: '全国高考' },
    { id: 'kr-xmas', name: '圣诞节 (크리스마스)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'kr-nye', name: '跨年夜 (제야의 종)', type: 'festival', month: 12, day: 31, days: 1, note: '普信阁敲钟' },
  ],
  FR: [
    { id: 'fr-ny', name: '元旦 (Jour de l\'An)', type: 'festival', month: 1, day: 1, days: 1, note: '香槟迎新' },
    { id: 'fr-epiphany', name: '主显节 (Épiphanie)', type: 'festival', month: 1, day: 6, days: 1, note: '分食国王饼寻瓷偶' },
    { id: 'fr-chandeleur', name: '圣烛节 (La Chandeleur)', type: 'festival', month: 2, day: 2, days: 1, note: '抛煎可丽饼' },
    { id: 'fr-valentine', name: '情人节 (Saint-Valentin)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'fr-mardi-gras', name: '忏悔星期二狂欢节 (Mardi Gras)', type: 'festival', month: 2, day: 17, days: 1, note: '尼斯狂欢与面具游行' },
    { id: 'fr-april', name: '四月鱼愚人节 (Poisson d\'Avril)', type: 'festival', month: 4, day: 1, days: 1, note: '背后贴纸鱼' },
    { id: 'fr-easter', name: '复活节 (Pâques)', type: 'festival', month: 4, day: 5, days: 2, note: '复活节钟声与巧克力彩蛋' },
    { id: 'fr-labor', name: '铃兰劳动节 (Fête du Travail)', type: 'festival', month: 5, day: 1, days: 1, note: '互赠铃兰花祈福' },
    { id: 'fr-victory', name: '二战胜利日 (Victoire 1945)', type: 'festival', month: 5, day: 8, days: 1, note: '' },
    { id: 'fr-ascension', name: '耶稣升天节 (Ascension)', type: 'festival', month: 5, day: 14, days: 1, note: '' },
    { id: 'fr-pentecost', name: '圣灵降临节 (Pentecôte)', type: 'festival', month: 5, day: 25, days: 1, note: '' },
    { id: 'fr-music', name: '夏至音乐节 (Fête de la Musique)', type: 'festival', month: 6, day: 21, days: 1, note: '全城街头免费音乐会' },
    { id: 'fr-bastille', name: '法国国庆日 (14 Juillet)', type: 'festival', month: 7, day: 14, days: 1, note: '香榭丽舍阅兵与铁塔烟火' },
    { id: 'fr-assumption', name: '圣母升天节 (Assomption)', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'fr-toussaint', name: '诸圣节 (Toussaint)', type: 'festival', month: 11, day: 1, days: 1, note: '献菊花追思' },
    { id: 'fr-armistice', name: '一战停战日 (Armistice 1918)', type: 'festival', month: 11, day: 11, days: 1, note: '' },
    { id: 'fr-beaujolais', name: '博若莱新酒节 (Beaujolais Nouveau)', type: 'festival', month: 11, day: 19, days: 1, note: '品尝当年新酿红酒' },
    { id: 'fr-st-nicolas', name: '圣尼古拉节 (Saint-Nicolas)', type: 'festival', month: 12, day: 6, days: 1, note: '法东姜饼与巡游' },
    { id: 'fr-xmas-eve', name: '圣诞夜 (Réveillon de Noël)', type: 'festival', month: 12, day: 24, days: 1, note: '圣诞大餐与树干蛋糕' },
    { id: 'fr-xmas', name: '圣诞节 (Noël)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'fr-nye', name: '圣西尔维斯特跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  GB: [
    { id: 'gb-ny', name: '元旦 (New Year\'s Day)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'gb-burns', name: '彭斯之夜 (Burns Night)', type: 'festival', month: 1, day: 25, days: 1, note: '苏格兰诗歌与哈吉斯' },
    { id: 'gb-valentine', name: '情人节 (Valentine\'s Day)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'gb-pancake', name: '煎饼日 (Pancake Day)', type: 'festival', month: 2, day: 17, days: 1, note: '煎饼赛跑' },
    { id: 'gb-st-patrick', name: '圣帕特里克节', type: 'festival', month: 3, day: 17, days: 1, note: '三叶草与绿色庆典' },
    { id: 'gb-mothers', name: '英国母亲节 (Mothering Sunday)', type: 'festival', month: 3, day: 15, days: 1, note: '' },
    { id: 'gb-april', name: '愚人节 (April Fools\' Day)', type: 'festival', month: 4, day: 1, days: 1, note: '' },
    { id: 'gb-easter', name: '复活节连假 (Easter)', type: 'festival', month: 4, day: 3, days: 4, note: '耶稣受难日至复活节周一' },
    { id: 'gb-st-george', name: '圣乔治日 (St. George\'s Day)', type: 'festival', month: 4, day: 23, days: 1, note: '英格兰守护神日' },
    { id: 'gb-may-day', name: '五朔节银行假日 (Early May Bank Holiday)', type: 'festival', month: 5, day: 4, days: 1, note: '' },
    { id: 'gb-spring-bh', name: '春季银行假日', type: 'festival', month: 5, day: 25, days: 1, note: '' },
    { id: 'gb-trooping', name: '国王官方寿辰阅兵 (Trooping the Colour)', type: 'festival', month: 6, day: 13, days: 1, note: '' },
    { id: 'gb-midsummer', name: '夏至 (Summer Solstice)', type: 'festival', month: 6, day: 21, days: 1, note: '巨石阵日出' },
    { id: 'gb-summer-bh', name: '夏季银行假日', type: 'festival', month: 8, day: 31, days: 1, note: '诺丁山狂欢节' },
    { id: 'gb-halloween', name: '万圣夜 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'gb-bonfire', name: '篝火之夜 (Guy Fawkes Night)', type: 'festival', month: 11, day: 5, days: 1, note: '烟火与篝火晚会' },
    { id: 'gb-remembrance', name: '国殇日 (Remembrance Day)', type: 'festival', month: 11, day: 11, days: 1, note: '佩戴虞美人花' },
    { id: 'gb-st-andrew', name: '圣安德鲁日', type: 'festival', month: 11, day: 30, days: 1, note: '苏格兰国庆' },
    { id: 'gb-xmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'gb-xmas', name: '圣诞节 (Christmas Day)', type: 'festival', month: 12, day: 25, days: 1, note: '圣诞布丁与烤火鸡' },
    { id: 'gb-boxing', name: '节礼日 (Boxing Day)', type: 'festival', month: 12, day: 26, days: 1, note: '大促与足球赛' },
    { id: 'gb-nye', name: '跨年夜 (Hogmanay / NYE)', type: 'festival', month: 12, day: 31, days: 1, note: '泰晤士河烟花' },
  ],
  DE: [
    { id: 'de-ny', name: '元旦 (Neujahr)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'de-epiphany', name: '三王节 (Heilige Drei Könige)', type: 'festival', month: 1, day: 6, days: 1, note: '' },
    { id: 'de-valentine', name: '情人节 (Valentinstag)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'de-rosenmontag', name: '玫瑰星期一狂欢节 (Rosenmontag)', type: 'festival', month: 2, day: 16, days: 1, note: '科隆花车大游行' },
    { id: 'de-womens', name: '国际妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
    { id: 'de-easter', name: '复活节 (Ostern)', type: 'festival', month: 4, day: 3, days: 4, note: '彩蛋树与复活节篝火' },
    { id: 'de-walpurgis', name: '沃普尔吉斯之夜 (Walpurgisnacht)', type: 'festival', month: 4, day: 30, days: 1, note: '女巫之夜与迎春舞会' },
    { id: 'de-labor', name: '劳动节 (Tag der Arbeit)', type: 'festival', month: 5, day: 1, days: 1, note: '立五月柱' },
    { id: 'de-ascension', name: '耶稣升天节 / 德国父亲节', type: 'festival', month: 5, day: 14, days: 1, note: '' },
    { id: 'de-pentecost', name: '圣灵降临节 (Pfingsten)', type: 'festival', month: 5, day: 25, days: 1, note: '' },
    { id: 'de-oktoberfest', name: '慕尼黑啤酒节 (Oktoberfest)', type: 'festival', month: 9, day: 19, days: 16, note: '啤酒大棚与巴伐利亚传统服饰' },
    { id: 'de-unity', name: '德国统一日 (Tag der Deutschen Einheit)', type: 'festival', month: 10, day: 3, days: 1, note: '德国国庆' },
    { id: 'de-reformation', name: '宗教改革日 (Reformationstag)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'de-all-saints', name: '诸圣节 (Allerheiligen)', type: 'festival', month: 11, day: 1, days: 1, note: '' },
    { id: 'de-st-martin', name: '圣马丁节 (Martinstag)', type: 'festival', month: 11, day: 11, days: 1, note: '提灯笼游行与烤鹅' },
    { id: 'de-nikolaus', name: '圣尼古拉日 (Nikolaustag)', type: 'festival', month: 12, day: 6, days: 1, note: '长靴里放糖果与圣诞集市' },
    { id: 'de-xmas-eve', name: '平安夜 (Heiligabend)', type: 'festival', month: 12, day: 24, days: 1, note: '热红酒与圣诞树' },
    { id: 'de-xmas', name: '圣诞节 (Weihnachten)', type: 'festival', month: 12, day: 25, days: 2, note: '圣诞两日连假' },
    { id: 'de-silvester', name: '跨年夜 (Silvester)', type: 'festival', month: 12, day: 31, days: 1, note: '全城烟火' },
  ],
  IT: [
    { id: 'it-ny', name: '元旦 (Capodanno)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'it-befana', name: '主显节 / 贝法娜女巫节 (Epifania)', type: 'festival', month: 1, day: 6, days: 1, note: '糖果与长筒袜' },
    { id: 'it-carnevale', name: '威尼斯狂欢节 (Carnevale)', type: 'festival', month: 2, day: 12, days: 6, note: '华丽面具与盛装巡游' },
    { id: 'it-valentine', name: '情人节 (San Valentino)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'it-womens', name: '含羞草妇女节 (Festa della Donna)', type: 'festival', month: 3, day: 8, days: 1, note: '赠送金黄色含羞草' },
    { id: 'it-easter', name: '复活节与小复活节 (Pasqua)', type: 'festival', month: 4, day: 5, days: 2, note: '鸽子面包与郊游野餐' },
    { id: 'it-liberation', name: '解放日 (Festa della Liberazione)', type: 'festival', month: 4, day: 25, days: 1, note: '' },
    { id: 'it-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'it-republic', name: '意大利共和国日 (Festa della Repubblica)', type: 'festival', month: 6, day: 2, days: 1, note: '国庆三色箭飞行表演' },
    { id: 'it-san-lorenzo', name: '圣洛伦佐流星夜 (Notte di San Lorenzo)', type: 'festival', month: 8, day: 10, days: 1, note: '仲夏夜观流星许愿' },
    { id: 'it-ferragosto', name: '八月节 (Ferragosto)', type: 'festival', month: 8, day: 15, days: 1, note: '盛夏海滨度假' },
    { id: 'it-all-saints', name: '诸圣节 (Ognissanti)', type: 'festival', month: 11, day: 1, days: 1, note: '' },
    { id: 'it-immaculate', name: '圣母无染原罪节', type: 'festival', month: 12, day: 8, days: 1, note: '开始布置圣诞树' },
    { id: 'it-xmas-eve', name: '平安夜 (Vigilia di Natale)', type: 'festival', month: 12, day: 24, days: 1, note: '海鲜大餐与潘娜托尼蛋糕' },
    { id: 'it-xmas', name: '圣诞节与圣斯德望日', type: 'festival', month: 12, day: 25, days: 2, note: '' },
    { id: 'it-nye', name: '跨年夜 (San Silvestro)', type: 'festival', month: 12, day: 31, days: 1, note: '扁豆招财跨年' },
  ],
  ES: [
    { id: 'es-ny', name: '元旦 (Año Nuevo)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'es-reyes', name: '三王节 (Día de Reyes)', type: 'festival', month: 1, day: 6, days: 1, note: '花车抛糖果、三王环饼' },
    { id: 'es-valentine', name: '情人节 (San Valentín)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'es-fallas', name: '瓦伦西亚法雅节 (Las Fallas)', type: 'festival', month: 3, day: 15, days: 5, note: '巨型雕塑与篝火烟花' },
    { id: 'es-semana-santa', name: '圣周 (Semana Santa)', type: 'festival', month: 4, day: 2, days: 4, note: '宗教巡游' },
    { id: 'es-sant-jordi', name: '圣乔治玫瑰与书节 (Sant Jordi)', type: 'festival', month: 4, day: 23, days: 1, note: '互赠玫瑰与书籍' },
    { id: 'es-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'es-san-juan', name: '圣胡安仲夏夜 (Noche de San Juan)', type: 'festival', month: 6, day: 23, days: 1, note: '海滩篝火与许愿' },
    { id: 'es-san-fermin', name: '奔牛节 (San Fermín)', type: 'festival', month: 7, day: 6, days: 9, note: '潘普洛纳红领巾狂欢' },
    { id: 'es-assumption', name: '圣母升天节', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'es-tomatina', name: '西红柿节 (La Tomatina)', type: 'festival', month: 8, day: 26, days: 1, note: '布尼奥尔番茄大战' },
    { id: 'es-hispanidad', name: '西班牙国庆日 (Fiesta Nacional)', type: 'festival', month: 10, day: 12, days: 1, note: '' },
    { id: 'es-all-saints', name: '诸圣节', type: 'festival', month: 11, day: 1, days: 1, note: '' },
    { id: 'es-constitution', name: '宪法日', type: 'festival', month: 12, day: 6, days: 1, note: '' },
    { id: 'es-xmas-eve', name: '平安夜 (Nochebuena)', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'es-xmas', name: '圣诞节 (Navidad)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'es-nye', name: '跨年夜 (Nochevieja)', type: 'festival', month: 12, day: 31, days: 1, note: '钟声敲响吃12颗葡萄' },
  ],
  RU: [
    { id: 'ru-ny', name: '新年长假 (Новый год)', type: 'festival', month: 1, day: 1, days: 6, note: '严寒老人、雪姑娘与新年枞树' },
    { id: 'ru-xmas', name: '东正教圣诞节 (Рождество)', type: 'festival', month: 1, day: 7, days: 1, note: '' },
    { id: 'ru-old-ny', name: '旧历新年 (Старый Новый год)', type: 'festival', month: 1, day: 14, days: 1, note: '' },
    { id: 'ru-tatiana', name: '塔季扬娜大学生节', type: 'festival', month: 1, day: 25, days: 1, note: '' },
    { id: 'ru-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'ru-defender', name: '祖国保卫者日 (День защитника)', type: 'festival', month: 2, day: 23, days: 1, note: '男士节' },
    { id: 'ru-maslenitsa', name: '谢肉节 / 送冬节 (Масленица)', type: 'festival', month: 2, day: 22, days: 7, note: '薄煎饼与焚烧稻草人迎春' },
    { id: 'ru-womens', name: '国际妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '鲜花与郁金香' },
    { id: 'ru-cosmonautics', name: '宇航员节 (День космонавтики)', type: 'festival', month: 4, day: 12, days: 1, note: '' },
    { id: 'ru-spring', name: '春与劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'ru-victory', name: '卫国战争胜利日 (День Победы)', type: 'festival', month: 5, day: 9, days: 1, note: '红场阅兵与礼花' },
    { id: 'ru-russia-day', name: '俄罗斯日 (День России)', type: 'festival', month: 6, day: 12, days: 1, note: '国庆' },
    { id: 'ru-scarlet-sails', name: '圣彼得堡红帆节 (Алые паруса)', type: 'festival', month: 6, day: 24, days: 1, note: '白夜毕业庆典与红帆船' },
    { id: 'ru-knowledge', name: '知识日 / 开学日', type: 'festival', month: 9, day: 1, days: 1, note: '' },
    { id: 'ru-unity', name: '民族团结日', type: 'festival', month: 11, day: 4, days: 1, note: '' },
    { id: 'ru-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '奥利维耶沙拉与钟声香槟' },
  ],
  US: [
    { id: 'us-new-year', name: "元旦 (New Year's Day)", type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'us-mlk', name: '马丁·路德·金日 (MLK Jr. Day)', type: 'festival', month: 1, day: 19, days: 1, note: '' },
    { id: 'us-groundhog', name: '土拨鼠日 (Groundhog Day)', type: 'festival', month: 2, day: 2, days: 1, note: '预测早春' },
    { id: 'us-superbowl', name: '超级碗周日 (Super Bowl Sunday)', type: 'festival', month: 2, day: 8, days: 1, note: '派对与中场秀' },
    { id: 'us-valentine', name: "情人节 (Valentine's Day)", type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'us-presidents', name: "总统日 (Presidents' Day)", type: 'festival', month: 2, day: 16, days: 1, note: '' },
    { id: 'us-st-patrick', name: "圣帕特里克节 (St. Patrick's Day)", type: 'festival', month: 3, day: 17, days: 1, note: '绿色游行' },
    { id: 'us-april-fools', name: '愚人节 (April Fools\' Day)', type: 'festival', month: 4, day: 1, days: 1, note: '' },
    { id: 'us-easter', name: '复活节 (Easter)', type: 'festival', month: 4, day: 5, days: 1, note: '寻彩蛋' },
    { id: 'us-mothers', name: "母亲节 (Mother's Day)", type: 'festival', month: 5, day: 10, days: 1, note: '' },
    { id: 'us-memorial', name: '阵亡将士纪念日 (Memorial Day)', type: 'festival', month: 5, day: 25, days: 1, note: '夏季假期开端' },
    { id: 'us-juneteenth', name: '六月节 (Juneteenth)', type: 'festival', month: 6, day: 19, days: 1, note: '' },
    { id: 'us-fathers', name: "父亲节 (Father's Day)", type: 'festival', month: 6, day: 21, days: 1, note: '' },
    { id: 'us-independence', name: '独立日 (Independence Day)', type: 'festival', month: 7, day: 4, days: 1, note: '烟花与烧烤' },
    { id: 'us-labor', name: '劳工节 (Labor Day)', type: 'festival', month: 9, day: 7, days: 1, note: '' },
    { id: 'us-columbus', name: '哥伦布日 (Columbus Day)', type: 'festival', month: 10, day: 12, days: 1, note: '' },
    { id: 'us-halloween', name: '万圣节 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: 'Trick or Treat' },
    { id: 'us-veterans', name: '退伍军人节 (Veterans Day)', type: 'festival', month: 11, day: 11, days: 1, note: '' },
    { id: 'us-thanksgiving', name: '感恩节 (Thanksgiving)', type: 'festival', month: 11, day: 26, days: 2, note: '烤火鸡与黑色星期五' },
    { id: 'us-christmas-eve', name: '平安夜 (Christmas Eve)', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'us-christmas', name: '圣诞节 (Christmas)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'us-nye', name: "跨年夜 (New Year's Eve)", type: 'festival', month: 12, day: 31, days: 1, note: '时代广场落球倒数' },
  ],
  CA: [
    { id: 'ca-ny', name: '元旦 (New Year\'s Day)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'ca-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'ca-family', name: '家庭日 (Family Day)', type: 'festival', month: 2, day: 16, days: 1, note: '' },
    { id: 'ca-easter', name: '复活节连假', type: 'festival', month: 4, day: 3, days: 4, note: '' },
    { id: 'ca-victoria', name: '维多利亚日 (Victoria Day)', type: 'festival', month: 5, day: 18, days: 1, note: '初夏烟花' },
    { id: 'ca-canada-day', name: '加拿大国庆日 (Canada Day)', type: 'festival', month: 7, day: 1, days: 1, note: '枫叶庆典与烟火' },
    { id: 'ca-civic', name: '公民假日 (Civic Holiday)', type: 'festival', month: 8, day: 3, days: 1, note: '' },
    { id: 'ca-labor', name: '劳工节 (Labour Day)', type: 'festival', month: 9, day: 7, days: 1, note: '' },
    { id: 'ca-thanksgiving', name: '加拿大感恩节 (Thanksgiving)', type: 'festival', month: 10, day: 12, days: 1, note: '赏枫季与火鸡大餐' },
    { id: 'ca-halloween', name: '万圣夜 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'ca-remembrance', name: '国殇日 (Remembrance Day)', type: 'festival', month: 11, day: 11, days: 1, note: '' },
    { id: 'ca-xmas', name: '圣诞节与节礼日', type: 'festival', month: 12, day: 25, days: 2, note: '' },
    { id: 'ca-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  AU: [
    { id: 'au-ny', name: '元旦 (New Year\'s Day)', type: 'festival', month: 1, day: 1, days: 1, note: '悉尼海港夏日烟花' },
    { id: 'au-day', name: '澳大利亚日 (Australia Day)', type: 'festival', month: 1, day: 26, days: 1, note: '国庆海滩烧烤' },
    { id: 'au-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'au-easter', name: '复活节连假', type: 'festival', month: 4, day: 3, days: 4, note: '' },
    { id: 'au-anzac', name: '澳新军团日 (ANZAC Day)', type: 'festival', month: 4, day: 25, days: 1, note: '黎明纪念仪式' },
    { id: 'au-kings', name: '国王诞辰假日', type: 'festival', month: 6, day: 8, days: 1, note: '' },
    { id: 'au-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'au-melbourne-cup', name: '墨尔本杯赛马节', type: 'festival', month: 11, day: 3, days: 1, note: '' },
    { id: 'au-xmas', name: '夏日圣诞节与节礼日', type: 'festival', month: 12, day: 25, days: 2, note: '南半球海滩圣诞' },
    { id: 'au-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  TH: [
    { id: 'th-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'th-makha', name: '万佛节 (Makha Bucha)', type: 'festival', month: 2, day: 24, days: 1, note: '寺庙巡烛礼' },
    { id: 'th-chakri', name: '节基王朝纪念日', type: 'festival', month: 4, day: 6, days: 1, note: '' },
    { id: 'th-songkran', name: '宋干节 / 泼水节 (Songkran)', type: 'festival', month: 4, day: 13, days: 3, note: '泰国新年泼水狂欢' },
    { id: 'th-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'th-visakha', name: '卫塞节 (Visakha Bucha)', type: 'festival', month: 5, day: 22, days: 1, note: '' },
    { id: 'th-mothers', name: '泰国母亲节', type: 'festival', month: 8, day: 12, days: 1, note: '茉莉花' },
    { id: 'th-loy-krathong', name: '水灯节与天灯节 (Loy Krathong)', type: 'festival', month: 11, day: 15, days: 2, note: '清迈万人天灯与放水灯' },
    { id: 'th-fathers', name: '泰国父亲节 / 国庆', type: 'festival', month: 12, day: 5, days: 1, note: '' },
    { id: 'th-constitution', name: '宪法日', type: 'festival', month: 12, day: 10, days: 1, note: '' },
    { id: 'th-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  IN: [
    { id: 'in-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'in-pongal', name: '丰收节 (Makar Sankranti / Pongal)', type: 'festival', month: 1, day: 14, days: 1, note: '放风筝与丰收庆典' },
    { id: 'in-republic', name: '共和国日 (Republic Day)', type: 'festival', month: 1, day: 26, days: 1, note: '新德里阅兵' },
    { id: 'in-holi', name: '洒红节 (Holi)', type: 'festival', month: 3, day: 4, days: 2, note: '色彩狂欢迎春' },
    { id: 'in-eid-fitr', name: '开斋节 (Eid al-Fitr)', type: 'festival', month: 3, day: 20, days: 1, note: '' },
    { id: 'in-independence', name: '印度独立日 (Independence Day)', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'in-ganesh', name: '象头神节 (Ganesh Chaturthi)', type: 'festival', month: 9, day: 14, days: 3, note: '' },
    { id: 'in-gandhi', name: '甘地诞辰 (Gandhi Jayanti)', type: 'festival', month: 10, day: 2, days: 1, note: '' },
    { id: 'in-dussehra', name: '十胜节 (Dussehra)', type: 'festival', month: 10, day: 20, days: 1, note: '' },
    { id: 'in-diwali', name: '排灯节 (Diwali)', type: 'festival', month: 11, day: 8, days: 5, note: '万灯节与烟火' },
    { id: 'in-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
  ],
  MY: [
    { id: 'my-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'my-thaipusam', name: '大宝森节 (Thaipusam)', type: 'festival', month: 2, day: 1, days: 1, note: '黑风洞庆典' },
    { id: 'my-cny', name: '农历新年', type: 'festival', month: 2, day: 17, days: 2, note: '捞生与舞狮' },
    { id: 'my-raya', name: '开斋节 (Hari Raya Aidilfitri)', type: 'festival', month: 3, day: 20, days: 2, note: '马来新年与开放门户' },
    { id: 'my-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'my-wesak', name: '卫塞节 (Wesak Day)', type: 'festival', month: 5, day: 31, days: 1, note: '' },
    { id: 'my-haji', name: '哈芝节 (Hari Raya Haji)', type: 'festival', month: 5, day: 27, days: 1, note: '' },
    { id: 'my-merdeka', name: '国庆日 (Hari Merdeka)', type: 'festival', month: 8, day: 31, days: 1, note: '' },
    { id: 'my-malaysia-day', name: '马来西亚日 (Malaysia Day)', type: 'festival', month: 9, day: 16, days: 1, note: '' },
    { id: 'my-deepavali', name: '屠妖节 (Deepavali)', type: 'festival', month: 11, day: 8, days: 1, note: '' },
    { id: 'my-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
  ],
  AE: [
    { id: 'ae-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '哈利法塔跨年灯光烟火' },
    { id: 'ae-eid-fitr', name: '开斋节 (Eid al-Fitr)', type: 'festival', month: 3, day: 20, days: 3, note: '' },
    { id: 'ae-arafat', name: '阿拉法特日', type: 'festival', month: 5, day: 26, days: 1, note: '' },
    { id: 'ae-eid-adha', name: '宰牲节 (Eid al-Adha)', type: 'festival', month: 5, day: 27, days: 3, note: '' },
    { id: 'ae-islamic-ny', name: '伊斯兰新年', type: 'festival', month: 6, day: 16, days: 1, note: '' },
    { id: 'ae-commemoration', name: '烈士纪念日', type: 'festival', month: 12, day: 1, days: 1, note: '' },
    { id: 'ae-national', name: '阿联酋国庆节 (UAE National Day)', type: 'festival', month: 12, day: 2, days: 2, note: '' },
  ],
  SA: [
    { id: 'sa-founding', name: '建国日 (Founding Day)', type: 'festival', month: 2, day: 22, days: 1, note: '' },
    { id: 'sa-eid-fitr', name: '开斋节 (Eid al-Fitr)', type: 'festival', month: 3, day: 20, days: 4, note: '' },
    { id: 'sa-eid-adha', name: '宰牲节 (Eid al-Adha)', type: 'festival', month: 5, day: 27, days: 4, note: '' },
    { id: 'sa-national', name: '沙特国庆日 (Saudi National Day)', type: 'festival', month: 9, day: 23, days: 1, note: '' },
  ],
  IL: [
    { id: 'il-purim', name: '普珥节 (Purim)', type: 'festival', month: 3, day: 3, days: 1, note: '化妆游行' },
    { id: 'il-passover', name: '逾越节 (Passover)', type: 'festival', month: 4, day: 2, days: 7, note: '无酵饼与家宴' },
    { id: 'il-independence', name: '独立日 (Yom Ha\'atzmaut)', type: 'festival', month: 4, day: 22, days: 1, note: '' },
    { id: 'il-shavuot', name: '五旬节 (Shavuot)', type: 'festival', month: 5, day: 22, days: 1, note: '' },
    { id: 'il-rosh-hashanah', name: '犹太新年 (Rosh Hashanah)', type: 'festival', month: 9, day: 12, days: 2, note: '苹果蘸蜂蜜' },
    { id: 'il-yom-kippur', name: '赎罪日 (Yom Kippur)', type: 'festival', month: 9, day: 21, days: 1, note: '' },
    { id: 'il-sukkot', name: '住棚节 (Sukkot)', type: 'festival', month: 9, day: 26, days: 7, note: '' },
    { id: 'il-hanukkah', name: '光明节 (Hanukkah)', type: 'festival', month: 12, day: 5, days: 8, note: '点亮九枝烛台' },
  ],
};

export function findCountryInfo(countryCode) {
  const code = String(countryCode || 'CN').toUpperCase();
  const alias = {
    JAPAN: 'JP',
    CHINA: 'CN',
    'UNITED-STATES': 'US',
    'UNITED-KINGDOM': 'GB',
    'SOUTH-KOREA': 'KR',
    GERMANY: 'DE',
    FRANCE: 'FR',
    ITALY: 'IT',
    SPAIN: 'ES',
    RUSSIA: 'RU',
    CANADA: 'CA',
    AUSTRALIA: 'AU',
    THAILAND: 'TH',
  }[code] || code;
  return ALL_NAGER_COUNTRIES.find(c => c.code === alias) || { code: alias, name: alias, en: alias, era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] };
}

function getOfflineWorldHolidays(countryCode) {
  const code = String(countryCode || '').toUpperCase();
  const raw = (typeof WORLD_HOLIDAYS_COMPACT !== 'undefined' && WORLD_HOLIDAYS_COMPACT?.[code]) || [];
  return raw.map((tuple, idx) => ({
    id: `world:${code.toLowerCase()}-${tuple[0]}-${tuple[1]}-${idx}`,
    name: String(tuple[2] || '').trim(),
    type: 'festival',
    month: Number(tuple[0]) || 1,
    day: Number(tuple[1]) || 1,
    days: 1,
    note: tuple[3] ? String(tuple[3]).trim() : '',
  })).filter(it => it.name);
}

function mergeHolidayLists(primaryList = [], secondaryList = []) {
  const merged = [...primaryList];
  const seenKey = new Set(merged.map(it => `${it.month}-${it.day}|${it.name.toLowerCase()}`));
  const seenDate = new Set(merged.map(it => `${it.month}-${it.day}`));
  for (const item of secondaryList) {
    const key = `${item.month}-${item.day}|${item.name.toLowerCase()}`;
    if (seenKey.has(key)) continue;
    // 若精选民俗库在同日已有中文名节日，跳过重复的纯外语法定假名
    if (primaryList.length > 0 && seenDate.has(`${item.month}-${item.day}`)) continue;
    seenKey.add(key);
    seenDate.add(`${item.month}-${item.day}`);
    merged.push(item);
  }
  return merged;
}

export function getCountryPreset(countryCode) {
  const info = findCountryInfo(countryCode);
  const localFolk = BUILTIN_COUNTRY_HOLIDAYS[info.code] || [];
  const offlineWorld = getOfflineWorldHolidays(info.code);
  const step1 = mergeHolidayLists(localFolk, offlineWorld);
  const items = mergeHolidayLists(step1, GLOBAL_OBSERVANCES);
  return {
    ...info,
    items: items.length ? items : (BUILTIN_COUNTRY_HOLIDAYS.CN || []),
  };
}

export async function fetchNagerHolidays(countryCode, year = new Date().getFullYear()) {
  const code = String(countryCode || 'CN').toUpperCase();
  const localFolk = BUILTIN_COUNTRY_HOLIDAYS[code] || [];
  if (code.startsWith('CUSTOM_')) {
    return localFolk;
  }
  const offlineWorld = getOfflineWorldHolidays(code);
  const offlineStep1 = mergeHolidayLists(localFolk, offlineWorld);
  // 已有完整离线全球 204 国数据时直接 0 延迟返回（并补充国际通用流行节日）
  if (offlineStep1.length) {
    return mergeHolidayLists(offlineStep1, GLOBAL_OBSERVANCES);
  }

  let remoteList = [];
  try {
    const res = await hostFetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${code}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length) {
        remoteList = data.map((item, idx) => {
          const parts = String(item.date || '').split('-');
          const month = Number(parts[1]) || 1;
          const day = Number(parts[2]) || 1;
          const name = String(item.localName || item.name || '').trim();
          const note = item.name && item.name !== item.localName ? String(item.name).trim() : '';
          return {
            id: `nager:${code.toLowerCase()}-${month}-${day}-${idx}`,
            name,
            type: 'festival',
            month,
            day,
            days: 1,
            note,
          };
        });
      }
    }
  } catch {
    // 离线降级
  }
  const finalMerged = mergeHolidayLists(localFolk, remoteList);
  return finalMerged.length ? finalMerged : (BUILTIN_COUNTRY_HOLIDAYS.CN || []);
}
