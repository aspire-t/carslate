/**
 * 参数解读词典：为 FIELDS 中每个字段提供事实性解释。
 * 只写定义、单位与测量口径、影响的用车体验，不写优劣评价与购买建议。
 */

export interface GlossaryEntry {
  key: string;
  label: string;
  /** 定义：这个参数表示什么 */
  definition: string;
  /** 测量/公布口径：单位、工况、由谁公布 */
  measurement: string;
  /** 影响什么使用体验 */
  impact: string;
}

export const GLOSSARY: Record<string, GlossaryEntry> = {
  // ---------- 基本参数 ----------
  price: {
    key: 'price',
    label: '厂商指导价',
    definition: '厂商公布的该配置整车指导价，不含选装包与地方补贴。',
    measurement: '单位为万元，取品牌官网该配置的官方指导价；不采集经销商报价与成交价。',
    impact: '决定购车预算区间，与实际落地价之间会有保险、上牌、税费与地方补贴差异，需要到店核对。',
  },
  level: {
    key: 'level',
    label: '级别',
    definition: '按车身尺寸与轴距划分的车型级别，如紧凑型、中型、中大型。',
    measurement: '按官网或工信部公告的车型分类填写，本站取值为小型、紧凑型、中型、中大型、MPV。',
    impact: '级别大致对应车内外尺寸与停车、掉头的体量感，是筛选候选车的第一层范围。',
  },
  bodyType: {
    key: 'bodyType',
    label: '车身类型',
    definition: '车身结构形式，本站分为轿车、SUV、MPV、两厢车。',
    measurement: '按工信部公告的车辆类别或品牌官网车身形式填写。',
    impact: '决定乘坐姿态、坐姿高低与装载开口形式，也影响日常上下车与装载大件物品的方式。',
  },
  energyType: {
    key: 'energyType',
    label: '能源类型',
    definition: '车辆动力来源的形式，本站分为纯电、插电混动、增程式、油电混动。',
    measurement: '按工信部公告的燃料种类与品牌官网动力形式填写。',
    impact: '决定是否需要充电条件以及长途时是否需要加油：纯电依赖充电桩，插混与增程可油可电，油电混动不接充电。',
  },
  seats: {
    key: 'seats',
    label: '座位数',
    definition: '车辆核准的乘员座位数量，不含儿童安全座椅占位。',
    measurement: '按工信部公告的核定载客人数或品牌官网座椅布局填写，单位为座。',
    impact: '决定一次出行可乘坐的人数，并与后排空间、地台形式相关。',
  },
  year: {
    key: 'year',
    label: '年款',
    definition: '厂商发布的车型年度版本，同一年款内的配置对应同一套官方参数。',
    measurement: '取品牌官网配置表标注的年款，如 2025 款记为 2025。',
    impact: '年款之间配置与价格常有调整，对比时需确认双方为同年款或注意差异。',
  },

  // ---------- 车身 ----------
  length: {
    key: 'length',
    label: '车长',
    definition: '车身前后最外端之间的长度。',
    measurement: '按工信部公告整车参数填写，单位为毫米（mm）。',
    impact: '影响停车入位的长度余量、转弯时车尾轨迹与车内纵向空间的基础。',
  },
  width: {
    key: 'width',
    label: '车宽',
    definition: '车身两侧最外端之间的宽度，不含后视镜。',
    measurement: '按工信部公告整车参数填写，单位为毫米（mm）；后视镜展开后的宽度通常大于该值。',
    impact: '影响老小区、立体车库等窄位的通行与开门余量，也与车内横向空间相关。',
  },
  height: {
    key: 'height',
    label: '车高',
    definition: '车身从地面到车顶最高点的垂直距离。',
    measurement: '按工信部公告整车参数填写，单位为毫米（mm）。',
    impact: '影响限高车库与充电车位的通行高度，也对应上车高度与坐姿。',
  },
  wheelbase: {
    key: 'wheelbase',
    label: '轴距',
    definition: '前后车轮中心之间的水平距离。',
    measurement: '按工信部公告整车参数填写，单位为毫米（mm）。',
    impact: '是车内纵向乘坐空间的主要尺寸基础，同时影响转弯半径与过坎时车身的姿态。',
  },
  curbWeight: {
    key: 'curbWeight',
    label: '整备质量',
    definition: '车辆在标准状态、不载人载货时的整车重量。',
    measurement: '按工信部公告整车参数填写，单位为千克（kg）。',
    impact: '与加速、制动距离、能耗以及轮胎磨损相关，也影响地下车库与举升设备的承重校核。',
  },
  trunkVolume: {
    key: 'trunkVolume',
    label: '后备厢容积',
    definition: '后排座椅按标准状态下后备厢可容纳的体积。',
    measurement: '按品牌官网公布的后备厢容积填写，单位为升（L）；不同厂商是否放倒座椅的口径可能不同，比较时看口径说明。',
    impact: '决定日常装载行李、婴儿车的能力，并与后备厢开口高度和形状一起影响装卸便利度。',
  },
  dragCoefficient: {
    key: 'dragCoefficient',
    label: '风阻系数',
    definition: '描述车身空气阻力大小的无量纲系数。',
    measurement: '按品牌官网公布的数值填写，单位记为 Cd；不同风洞与测试工况下数值会有差异。',
    impact: '在高速行驶时影响电耗与车内风噪的表现，实际表现还取决于车速与环境。',
  },

  // ---------- 三电与动力 ----------
  batteryCapacity: {
    key: 'batteryCapacity',
    label: '电池容量',
    definition: '车载动力电池组的额定能量容量。',
    measurement: '按工信部公告或品牌官网的电池额定能量填写，单位为千瓦时（kWh）。',
    impact: '与纯电续航、充电时长和整车成本直接相关；续航还受电耗与环境温度影响。',
  },
  batteryType: {
    key: 'batteryType',
    label: '电池类型',
    definition: '动力电池的正极材料体系，本站分为磷酸铁锂、三元锂、其他。',
    measurement: '按工信部公告或品牌官网的电池种类填写。',
    impact: '对应不同的能量密度与低温性能特性，也关系到充电策略与电池热管理方式。',
  },
  platform800v: {
    key: 'platform800v',
    label: '800V 高压平台',
    definition: '整车高压电气系统是否采用约 800V 电压等级的平台。',
    measurement: '按品牌官网公布的高压平台电压等级记为“有”或“无”。',
    impact: '影响最大快充功率上限与充电发热控制；实际充电速度还取决于充电桩功率与电池状态。',
  },
  cltcRange: {
    key: 'cltcRange',
    label: 'CLTC 纯电续航',
    definition: '在 CLTC 工况下测得的纯电续驶里程；插混与增程车型指纯电部分可行驶的里程。',
    measurement: '按工信部公告或品牌官网标注的 CLTC 续驶里程填写，单位为千米（km）。CLTC 为中国轻型汽车行驶工况，属台架（实验室）工况，与实际道路续航通常有差距。',
    impact: '用于估算一次充电的可行驶范围；真实续航受高速比例、空调使用、环境温度与载重影响。',
  },
  cltcConsumption: {
    key: 'cltcConsumption',
    label: 'CLTC 百公里电耗',
    definition: 'CLTC 工况下行驶 100 公里所消耗的电量。',
    measurement: '按工信部公告或品牌官网标注数值填写，单位为千瓦时每百公里（kWh/100km），为台架工况值。',
    impact: '用于估算日常充电费用与同样电池容量下的续航表现；实际电耗随车速、温度与用电器而变化。',
  },
  motorPower: {
    key: 'motorPower',
    label: '电机总功率',
    definition: '驱动电机额定/峰值输出功率，多电机车型为各电机之和。',
    measurement: '按工信部公告或品牌官网的电机功率填写，单位为千瓦（kW）；部分厂商区分峰值功率与额定功率，本站取官网标注值。',
    impact: '与加速能力、高速超车时的动力储备相关，同时影响高负载时的电耗。',
  },
  motorTorque: {
    key: 'motorTorque',
    label: '电机总扭矩',
    definition: '驱动电机输出的扭矩，多电机车型为各电机之和。',
    measurement: '按工信部公告或品牌官网数值填写，单位为牛·米（N·m）。',
    impact: '影响起步与低速时的推力感受，也与爬坡与满载行驶的动力余量相关。',
  },
  zeroTo100: {
    key: 'zeroTo100',
    label: '0-100km/h 加速',
    definition: '车辆从静止加速到时速 100 公里所需的时间。',
    measurement: '按品牌官网公布的官方数据填写，单位为秒（s）；测试条件（电量、载重、路面）由厂商说明。',
    impact: '反映直线加速能力；日常行驶中与之相关的更多是中高速超车时的动力响应。',
  },
  topSpeed: {
    key: 'topSpeed',
    label: '最高车速',
    definition: '厂商公布的车辆最高行驶速度。',
    measurement: '按品牌官网或工信部公告数值填写，单位为千米每小时（km/h）。',
    impact: '反映动力系统的持续输出能力；中国道路最高限速为 120km/h。',
  },
  driveType: {
    key: 'driveType',
    label: '驱动方式',
    definition: '驱动电机的布置与驱动轮形式，本站分为前置前驱、后置后驱、双电机四驱。',
    measurement: '按品牌官网或工信部公告的驱动形式填写。',
    impact: '影响起步姿态、湿滑路面与雪地行驶时的循迹表现，也与后备厢空间和前舱布局相关。',
  },

  // ---------- 补能 ----------
  fastChargePower: {
    key: 'fastChargePower',
    label: '最大快充功率',
    definition: '直流快充时车辆可接受的最大充电功率。',
    measurement: '按品牌官网公布的最大直流充电功率填写，单位为千瓦（kW）；该值为峰值，实际功率随电量、温度与充电桩能力变化。',
    impact: '决定在快充桩上补能所需时长的上限，需要车辆、充电桩与电池温度条件同时满足。',
  },
  fastChargeTime30to80: {
    key: 'fastChargeTime30to80',
    label: '快充时间（10%-80%）',
    definition: '电量从低电量区间充至 80% 所需的时间，本站字段按 30% 至 80% 区间采集（字段名沿用“快充时间（10%-80%）”）。',
    measurement: '按品牌官网在指定充电功率与环境温度下的公布数据填写，单位为分钟（min）；实际时间受充电桩功率、电池温度与初始电量影响。',
    impact: '用于估算长途途中一次补能的停留时间。',
  },
  slowChargePower: {
    key: 'slowChargePower',
    label: '慢充功率',
    definition: '交流慢充时车辆可接受的最大功率。',
    measurement: '按品牌官网公布的交流充电功率填写，单位为千瓦（kW）。',
    impact: '决定家用充电桩或随车充一夜（约 8 小时）能补充的电量，与家用桩报装容量相关。',
  },
  v2lPower: {
    key: 'v2lPower',
    label: '对外放电功率',
    definition: '车辆对外供电（V2L）时可持续输出的功率。',
    measurement: '按品牌官网公布数值填写，单位为千瓦（kW）；0 表示不含该功能。',
    impact: '决定露营、户外或应急时能带动哪些电器，如电水壶、电磁炉或照明设备。',
  },
  heatPump: {
    key: 'heatPump',
    label: '热泵空调',
    definition: '空调系统是否采用热泵制热，而不是仅依靠电阻加热器。',
    measurement: '按品牌官网配置表记为“有”或“无”。',
    impact: '影响低温环境下的制热效率与冬季续航的下降幅度，实际效果取决于环境温度与整车热管理策略。',
  },

  // ---------- 底盘转向 ----------
  frontSuspension: {
    key: 'frontSuspension',
    label: '前悬架类型',
    definition: '前轮悬架的结构形式，本站分为麦弗逊式、双叉臂式、多连杆、其他。',
    measurement: '按品牌官网或工信部公告的前悬架形式填写。',
    impact: '影响转向时的车身支撑与路感传递，并占用前舱空间；实际乘坐感受还与调校和轮胎有关。',
  },
  rearSuspension: {
    key: 'rearSuspension',
    label: '后悬架类型',
    definition: '后轮悬架的结构形式，本站分为麦弗逊式、多连杆、扭力梁式、空气悬架、其他。',
    measurement: '按品牌官网或工信部公告的后悬架形式填写。',
    impact: '影响后排乘坐的颠簸过滤与后备厢空间布置。',
  },
  airSuspension: {
    key: 'airSuspension',
    label: '空气悬架',
    definition: '是否配备以空气弹簧为弹性元件的悬架系统。',
    measurement: '按品牌官网配置表记为“有”或“无”；部分车型为选装或仅高配提供。',
    impact: '可实现车身高度调节与不同的软硬设定，在装载、通过性与上下车便利性上有作用，同时需关注后续维护。',
  },
  cdcDamping: {
    key: 'cdcDamping',
    label: '可变阻尼减振',
    definition: '减振器阻尼是否可随路况或驾驶模式调节。',
    measurement: '按品牌官网配置表记为“有”或“无”。',
    impact: '影响不同路面与不同驾驶模式下底盘的软硬表现。',
  },
  minTurningRadius: {
    key: 'minTurningRadius',
    label: '最小转弯半径',
    definition: '车辆以低速满打方向行驶时，外侧前轮轨迹圆的最小半径。',
    measurement: '按品牌官网公布数值填写，单位为米（m）。',
    impact: '影响窄路掉头、地下车库弯道与侧方停车的操作难度。',
  },

  // ---------- 智能驾驶 ----------
  adasLevel: {
    key: 'adasLevel',
    label: '辅助驾驶级别',
    definition: '厂商公布的驾驶辅助系统级别，本站取值为 L2、L2+、L2++、L3。',
    measurement: '按品牌官网对辅助驾驶系统的标注填写；级别由厂商命名，不同厂商对 L2+ 与 L2++ 的定义口径不完全一致。',
    impact: '说明车辆可提供哪些驾驶辅助功能以及驾驶员需要保持的接管责任；实际功能清单以官方配置表为准。',
  },
  adasChip: {
    key: 'adasChip',
    label: '智驾芯片',
    definition: '负责辅助驾驶计算的芯片型号或方案名称。',
    measurement: '按品牌官网配置表标注的芯片名称填写，为文本信息。',
    impact: '决定辅助驾驶功能的算力平台与后续功能升级能力，具体表现取决于软件版本与传感器组合。',
  },
  lidarCount: {
    key: 'lidarCount',
    label: '激光雷达数量',
    definition: '车身上用于辅助驾驶的激光雷达数量。',
    measurement: '按品牌官网配置表统计，单位为颗。',
    impact: '为辅助驾驶提供三维测距信息，与摄像头、雷达共同参与环境感知；不装激光雷达的车型仍可使用视觉方案。',
  },
  cameraCount: {
    key: 'cameraCount',
    label: '车外摄像头数量',
    definition: '车身上用于辅助驾驶与泊车影像的车外摄像头数量。',
    measurement: '按品牌官网配置表统计，单位为个。',
    impact: '影响环视画面数量与辅助驾驶的视觉感知覆盖范围。',
  },
  radarCount: {
    key: 'radarCount',
    label: '毫米波雷达数量',
    definition: '车身上用于测距测速的毫米波雷达数量。',
    measurement: '按品牌官网配置表统计，单位为个。',
    impact: '参与自适应巡航、盲区监测等功能的距离与速度感知。',
  },
  highwayNoa: {
    key: 'highwayNoa',
    label: '高速领航辅助',
    definition: '在高速公路与城市快速路场景下，车辆是否支持按导航路线自动辅助行驶（跟车、变道、进出匝道等）。',
    measurement: '按品牌官网配置表记为“有”或“无”；是否为标配、选装或需订阅以官网说明为准。',
    impact: '影响长途驾驶时驾驶辅助的可用范围，使用中驾驶员仍需全程监督并随时接管。',
  },
  cityNoa: {
    key: 'cityNoa',
    label: '城市领航辅助',
    definition: '在城市道路场景下，车辆是否支持按导航路线自动辅助行驶。',
    measurement: '按品牌官网配置表记为“有”或“无”；开通城市范围、功能状态与是否订阅以官方说明为准。',
    impact: '影响城市通勤时驾驶辅助的可用范围，使用中驾驶员仍需全程监督并随时接管。',
  },

  // ---------- 座舱与舒适 ----------
  screenSize: {
    key: 'screenSize',
    label: '中控屏尺寸',
    definition: '中控台中央显示屏的对角线尺寸。',
    measurement: '按品牌官网配置表填写，单位为英寸。',
    impact: '与车机界面的可读性和分屏操作相关，实际显示效果还取决于分辨率与系统界面。',
  },
  hud: {
    key: 'hud',
    label: 'HUD 抬头显示',
    definition: '是否配备将车速、导航等信息投射到前挡风玻璃或专用面板上的抬头显示。',
    measurement: '按品牌官网配置表记为“有”或“无”。',
    impact: '减少驾驶时低头看仪表的次数，投射内容与亮度以实车为准。',
  },
  frontSeatHeat: {
    key: 'frontSeatHeat',
    label: '前排座椅加热',
    definition: '前排座椅是否具备加热功能。',
    measurement: '按品牌官网配置表记为“有”或“无”；覆盖主副驾与档位以官方配置表为准。',
    impact: '影响冬季上车后的乘坐体感，与热泵空调共同影响冬季取暖方式。',
  },
  frontSeatVent: {
    key: 'frontSeatVent',
    label: '前排座椅通风',
    definition: '前排座椅是否具备通风功能。',
    measurement: '按品牌官网配置表记为“有”或“无”；覆盖主副驾与档位以官方配置表为准。',
    impact: '影响夏季与长时间驾驶时座椅与背部接触面的闷热程度。',
  },
  frontSeatMassage: {
    key: 'frontSeatMassage',
    label: '前排座椅按摩',
    definition: '前排座椅是否具备按摩功能。',
    measurement: '按品牌官网配置表记为“有”或“无”；按摩模式与是否覆盖副驾以官方配置表为准。',
    impact: '影响长途驾驶时的乘坐疲劳缓解方式，实际力度与模式以实车体验为准。',
  },
  rearSeatHeat: {
    key: 'rearSeatHeat',
    label: '后排座椅加热',
    definition: '后排座椅是否具备加热功能。',
    measurement: '按品牌官网配置表记为“有”或“无”；覆盖座位数以官方配置表为准。',
    impact: '影响后排乘客在冬季的乘坐体感，家庭用车时与后排使用频率相关。',
  },
  fridge: {
    key: 'fridge',
    label: '车载冰箱',
    definition: '是否配备可制冷或保温的车载冰箱。',
    measurement: '按品牌官网配置表记为“有”或“无”；容积与温区范围以官方说明为准。',
    impact: '影响长途、露营与带儿童出行时存放饮料和食物的方式。',
  },
  sunroof: {
    key: 'sunroof',
    label: '天窗类型',
    definition: '车顶玻璃与开启结构的类型，本站分为无、普通天窗、全景天幕/天窗。',
    measurement: '按品牌官网配置表填写。',
    impact: '影响车内采光与头部空间感，以及夏季暴晒下车内温度与遮阳配置的需求。',
  },
  audioBrand: {
    key: 'audioBrand',
    label: '音响品牌',
    definition: '车载音响系统的品牌或方案名称。',
    measurement: '按品牌官网配置表标注填写，为文本信息。',
    impact: '说明音响系统的合作品牌与调音方案，实际听感还取决于扬声器数量、布局与音源。',
  },
  speakerCount: {
    key: 'speakerCount',
    label: '扬声器数量',
    definition: '车内扬声器的数量。',
    measurement: '按品牌官网配置表统计，单位为个。',
    impact: '与声场布局和车内听音表现相关，具体效果还取决于扬声器位置与功放配置。',
  },
  wirelessCharging: {
    key: 'wirelessCharging',
    label: '手机无线充电',
    definition: '是否配备手机无线充电面板。',
    measurement: '按品牌官网配置表记为“有”或“无”；支持位置数与功率以官方配置表为准。',
    impact: '影响日常上车后为手机补电的便利性，与手机型号及保护壳厚度也有关。',
  },
  powerTailgate: {
    key: 'powerTailgate',
    label: '电动尾门',
    definition: '后备厢尾门是否电动开启与关闭。',
    measurement: '按品牌官网配置表记为“有”或“无”；是否带感应开启以官方配置表为准。',
    impact: '影响双手拿物时开关后备厢的便利性，也与尾门开合速度与高度设置相关。',
  },
  rearScreen: {
    key: 'rearScreen',
    label: '后排娱乐屏',
    definition: '后排是否配备独立娱乐显示屏。',
    measurement: '按品牌官网配置表记为“有”或“无”；屏幕位置与数量以官方配置表为准。',
    impact: '影响后排乘客（尤其是儿童）在长途出行时的使用方式。',
  },
};
