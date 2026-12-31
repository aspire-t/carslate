/**
 * 车型对比字段定义：约 60 个影响 15-30 万新能源车决策的字段。
 * 所有数值统一单位；core 标记分层录入的核心字段（18 个）。
 */

import type { Coverage } from './types.js';

export type FieldGroup =
  | 'basic'
  | 'body'
  | 'powertrain'
  | 'charging'
  | 'chassis'
  | 'adas'
  | 'cabin';

export const GROUP_LABELS: Record<FieldGroup, string> = {
  basic: '基本参数',
  body: '车身',
  powertrain: '三电与动力',
  charging: '补能',
  chassis: '底盘转向',
  adas: '智能驾驶',
  cabin: '座舱与舒适',
};

export type FieldType = 'number' | 'enum' | 'bool' | 'text';

export interface FieldDef {
  key: string;
  label: string;
  group: FieldGroup;
  type: FieldType;
  unit?: string;
  /** 是否为分层录入的核心字段 */
  core?: boolean;
  /** enum 的可选值及中文名 */
  options?: Record<string, string>;
  /** 合理性校验范围 */
  min?: number;
  max?: number;
  description?: string;
}

export const FIELDS: FieldDef[] = [
  // ---------- 基本参数 ----------
  { key: 'price', label: '厂商指导价', group: 'basic', type: 'number', unit: '万元', core: true, min: 3, max: 80 },
  {
    key: 'level', label: '级别', group: 'basic', type: 'enum', core: true,
    options: { mini: '小型', compact: '紧凑型', midsize: '中型', large: '中大型', mpv: 'MPV' },
  },
  {
    key: 'bodyType', label: '车身类型', group: 'basic', type: 'enum', core: true,
    options: { sedan: '轿车', suv: 'SUV', mpv: 'MPV', hatchback: '两厢车' },
  },
  {
    key: 'energyType', label: '能源类型', group: 'basic', type: 'enum', core: true,
    options: { bev: '纯电', phev: '插电混动', erev: '增程式', hev: '油电混动' },
  },
  { key: 'seats', label: '座位数', group: 'basic', type: 'number', unit: '座', core: true, min: 2, max: 9 },
  { key: 'year', label: '年款', group: 'basic', type: 'number', unit: '年', core: true, min: 2020, max: 2030 },

  // ---------- 车身 ----------
  { key: 'length', label: '车长', group: 'body', type: 'number', unit: 'mm', core: true, min: 3000, max: 6000 },
  { key: 'width', label: '车宽', group: 'body', type: 'number', unit: 'mm', core: true, min: 1500, max: 2300 },
  { key: 'height', label: '车高', group: 'body', type: 'number', unit: 'mm', core: true, min: 1200, max: 2200 },
  { key: 'wheelbase', label: '轴距', group: 'body', type: 'number', unit: 'mm', core: true, min: 2000, max: 3800 },
  { key: 'curbWeight', label: '整备质量', group: 'body', type: 'number', unit: 'kg', min: 800, max: 3500 },
  { key: 'trunkVolume', label: '后备厢容积', group: 'body', type: 'number', unit: 'L', min: 100, max: 3000 },
  { key: 'dragCoefficient', label: '风阻系数', group: 'body', type: 'number', unit: 'Cd', min: 0.15, max: 0.5 },

  // ---------- 三电与动力 ----------
  { key: 'batteryCapacity', label: '电池容量', group: 'powertrain', type: 'number', unit: 'kWh', core: true, min: 10, max: 200 },
  {
    key: 'batteryType', label: '电池类型', group: 'powertrain', type: 'enum', core: true,
    options: { lfp: '磷酸铁锂', nmc: '三元锂', other: '其他' },
  },
  { key: 'platform800v', label: '800V 高压平台', group: 'powertrain', type: 'bool' },
  { key: 'cltcRange', label: 'CLTC 纯电续航', group: 'powertrain', type: 'number', unit: 'km', core: true, min: 50, max: 1500 },
  { key: 'cltcConsumption', label: 'CLTC 百公里电耗', group: 'powertrain', type: 'number', unit: 'kWh/100km', min: 8, max: 35 },
  { key: 'motorPower', label: '电机总功率', group: 'powertrain', type: 'number', unit: 'kW', core: true, min: 30, max: 1200 },
  { key: 'motorTorque', label: '电机总扭矩', group: 'powertrain', type: 'number', unit: 'N·m', min: 60, max: 2000 },
  { key: 'zeroTo100', label: '0-100km/h 加速', group: 'powertrain', type: 'number', unit: 's', core: true, min: 1.5, max: 20 },
  { key: 'topSpeed', label: '最高车速', group: 'powertrain', type: 'number', unit: 'km/h', min: 100, max: 350 },
  {
    key: 'driveType', label: '驱动方式', group: 'powertrain', type: 'enum', core: true,
    options: { fwd: '前置前驱', rwd: '后置后驱', awd: '双电机四驱' },
  },

  // ---------- 补能 ----------
  { key: 'fastChargePower', label: '最大快充功率', group: 'charging', type: 'number', unit: 'kW', core: true, min: 20, max: 600 },
  { key: 'fastChargeTime30to80', label: '快充时间（10%-80%）', group: 'charging', type: 'number', unit: 'min', min: 5, max: 120 },
  { key: 'slowChargePower', label: '慢充功率', group: 'charging', type: 'number', unit: 'kW', min: 1, max: 22 },
  { key: 'v2lPower', label: '对外放电功率', group: 'charging', type: 'number', unit: 'kW', min: 0, max: 10 },
  { key: 'heatPump', label: '热泵空调', group: 'charging', type: 'bool', core: true },

  // ---------- 底盘转向 ----------
  {
    key: 'frontSuspension', label: '前悬架类型', group: 'chassis', type: 'enum',
    options: { macpherson: '麦弗逊式', double_wishbone: '双叉臂式', multilink: '多连杆', other: '其他' },
  },
  {
    key: 'rearSuspension', label: '后悬架类型', group: 'chassis', type: 'enum',
    options: { macpherson: '麦弗逊式', multilink: '多连杆', torsion_beam: '扭力梁式', air: '空气悬架', other: '其他' },
  },
  { key: 'airSuspension', label: '空气悬架', group: 'chassis', type: 'bool' },
  { key: 'cdcDamping', label: '可变阻尼减振', group: 'chassis', type: 'bool' },
  { key: 'minTurningRadius', label: '最小转弯半径', group: 'chassis', type: 'number', unit: 'm', min: 4, max: 8 },

  // ---------- 智能驾驶 ----------
  {
    key: 'adasLevel', label: '辅助驾驶级别', group: 'adas', type: 'enum',
    options: { L2: 'L2', L2plus: 'L2+', L2plusplus: 'L2++', L3: 'L3' },
  },
  { key: 'adasChip', label: '智驾芯片', group: 'adas', type: 'text' },
  { key: 'lidarCount', label: '激光雷达数量', group: 'adas', type: 'number', unit: '颗', min: 0, max: 6 },
  { key: 'cameraCount', label: '车外摄像头数量', group: 'adas', type: 'number', unit: '个', min: 0, max: 20 },
  { key: 'radarCount', label: '毫米波雷达数量', group: 'adas', type: 'number', unit: '个', min: 0, max: 12 },
  { key: 'highwayNoa', label: '高速领航辅助', group: 'adas', type: 'bool' },
  { key: 'cityNoa', label: '城市领航辅助', group: 'adas', type: 'bool' },

  // ---------- 座舱与舒适 ----------
  { key: 'screenSize', label: '中控屏尺寸', group: 'cabin', type: 'number', unit: '英寸', min: 8, max: 20 },
  { key: 'hud', label: 'HUD 抬头显示', group: 'cabin', type: 'bool' },
  { key: 'frontSeatHeat', label: '前排座椅加热', group: 'cabin', type: 'bool' },
  { key: 'frontSeatVent', label: '前排座椅通风', group: 'cabin', type: 'bool' },
  { key: 'frontSeatMassage', label: '前排座椅按摩', group: 'cabin', type: 'bool' },
  { key: 'rearSeatHeat', label: '后排座椅加热', group: 'cabin', type: 'bool' },
  { key: 'fridge', label: '车载冰箱', group: 'cabin', type: 'bool' },
  {
    key: 'sunroof', label: '天窗类型', group: 'cabin', type: 'enum',
    options: { none: '无', sunroof: '普通天窗', panoramic: '全景天幕/天窗' },
  },
  { key: 'audioBrand', label: '音响品牌', group: 'cabin', type: 'text' },
  { key: 'speakerCount', label: '扬声器数量', group: 'cabin', type: 'number', unit: '个', min: 4, max: 32 },
  { key: 'wirelessCharging', label: '手机无线充电', group: 'cabin', type: 'bool' },
  { key: 'powerTailgate', label: '电动尾门', group: 'cabin', type: 'bool' },
  { key: 'rearScreen', label: '后排娱乐屏', group: 'cabin', type: 'bool' },
];

export const FIELD_MAP: Map<string, FieldDef> = new Map(FIELDS.map((f) => [f.key, f]));

/** 18 个核心字段（与设计文档 global constraints 一致） */
export const CORE_FIELD_KEYS: readonly string[] = [
  'price',
  'level',
  'bodyType',
  'energyType',
  'seats',
  'year',
  'length',
  'width',
  'height',
  'wheelbase',
  'batteryCapacity',
  'batteryType',
  'cltcRange',
  'motorPower',
  'zeroTo100',
  'driveType',
  'fastChargePower',
  'heatPump',
];

/** 按覆盖档位返回必填字段：core 只返回核心字段，full 返回全部字段 */
export function requiredFields(coverage: Coverage = 'full'): FieldDef[] {
  if (coverage === 'core') return FIELDS.filter((f) => f.core);
  return FIELDS;
}
