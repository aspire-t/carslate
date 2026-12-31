/**
 * 到店确认清单：固定 6 组客观核实项，用参数表已填数值生成可核对的句子，
 * 缺失的参数只写“参数表未收录”，不把缺失当成“无”，不评价好坏。
 */

import { formatValue } from './compare.js';
import { FIELD_MAP } from './fields.js';
import type { SpecValue } from './types.js';

export interface ChecklistSection {
  key: 'space' | 'infotainment' | 'charging' | 'testdrive' | 'configs' | 'price';
  title: string;
  items: string[];
}

export interface ChecklistTrim {
  id: string;
  brand: string;
  series: string;
  name: string;
  specs: Record<string, SpecValue>;
}

/** [展示用名, 字段 key]：展示名避免使用“最大/最小”这类字样 */
type Fact = [label: string, key: string];

function paramValue(specs: Record<string, SpecValue>, key: string): string | null {
  const raw = specs[key] as SpecValue | null | undefined;
  if (raw === undefined || raw === null) return null;
  const field = FIELD_MAP.get(key);
  return field ? formatValue(field, raw) : String(raw);
}

function annotate(specs: Record<string, SpecValue>, facts: Fact[]): string {
  const parts: string[] = [];
  for (const [label, key] of facts) {
    const value = paramValue(specs, key);
    if (value === null) continue;
    const isBool = FIELD_MAP.get(key)?.type === 'bool';
    parts.push(isBool ? `${label}：${value}` : `${label} ${value}`);
  }
  return parts.length > 0 ? `；参数表标注 ${parts.join('、')}` : '；参数表未收录相关参数，到店实测确认';
}

export function buildChecklist(trim: ChecklistTrim): ChecklistSection[] {
  const { specs } = trim;
  const fullName = `${trim.brand} ${trim.series} ${trim.name}`.trim();

  return [
    {
      key: 'space',
      title: '空间',
      items: [
        `确认后排乘坐两人与三人时的腿部、头部与横向余量是否满足常用乘坐者${annotate(specs, [
          ['轴距', 'wheelbase'],
          ['车长', 'length'],
          ['车宽', 'width'],
          ['车高', 'height'],
        ])}`,
        `确认后备厢能否放下常用行李箱或婴儿车，以及尾门开口高度与地台高度${annotate(specs, [
          ['后备厢容积', 'trunkVolume'],
        ])}`,
        `确认座位布局的第二排与第三排进出方式和坐姿${annotate(specs, [['座位数', 'seats']])}`,
      ],
    },
    {
      key: 'infotainment',
      title: '车机与屏幕',
      items: [
        `现场操作中控屏，确认菜单层级与常用功能入口是否容易找到${annotate(specs, [
          ['中控屏尺寸', 'screenSize'],
        ])}`,
        '确认手机互联、导航与语音控制在现场演示中的实际表现',
        `确认抬头显示的位置与可读性${annotate(specs, [['HUD 抬头显示', 'hud']])}`,
        `确认后排屏幕可观看的内容与操作方式${annotate(specs, [['后排娱乐屏', 'rearScreen']])}`,
      ],
    },
    {
      key: 'charging',
      title: '真实补能',
      items: [
        `确认快充从 30% 到 80% 的实际耗时与充电功率变化${annotate(specs, [
          ['快充功率', 'fastChargePower'],
          ['快充时间（30%-80%）', 'fastChargeTime30to80'],
        ])}`,
        `确认家用慢充桩的安装条件与所需时间${annotate(specs, [['慢充功率', 'slowChargePower']])}`,
        `确认日常工况续航与标注续航的差异来源${annotate(specs, [
          ['CLTC 纯电续航', 'cltcRange'],
          ['电池容量', 'batteryCapacity'],
          ['电池类型', 'batteryType'],
        ])}`,
        `确认空调与对外放电在实际使用中的工作条件${annotate(specs, [
          ['热泵空调', 'heatPump'],
          ['对外放电功率', 'v2lPower'],
        ])}`,
      ],
    },
    {
      key: 'testdrive',
      title: '试驾质感',
      items: [
        `试驾时通过减速带与连续起伏路，记录底盘滤振与车身摆动${annotate(specs, [
          ['前悬架类型', 'frontSuspension'],
          ['后悬架类型', 'rearSuspension'],
          ['空气悬架', 'airSuspension'],
          ['可变阻尼减振', 'cdcDamping'],
        ])}`,
        `试驾时感受加速与制动踏板的响应${annotate(specs, [
          ['0-100km/h 加速', 'zeroTo100'],
          ['电机总功率', 'motorPower'],
          ['驱动方式', 'driveType'],
        ])}`,
        `试驾时在低速与掉头路段确认转向手感与转弯半径${annotate(specs, [
          ['转弯半径', 'minTurningRadius'],
          ['整备质量', 'curbWeight'],
        ])}`,
        `试驾时记录常用车速下的胎噪与风噪表现${annotate(specs, [['风阻系数', 'dragCoefficient']])}`,
      ],
    },
    {
      key: 'configs',
      title: '配置实车有无',
      items: [
        `确认到店实车为 ${fullName}，并核对铭牌信息与参数表一致${annotate(specs, [['年款', 'year']])}`,
        `逐项确认座椅功能在实车上的位置与开关${annotate(specs, [
          ['前排座椅加热', 'frontSeatHeat'],
          ['前排座椅通风', 'frontSeatVent'],
          ['前排座椅按摩', 'frontSeatMassage'],
          ['后排座椅加热', 'rearSeatHeat'],
        ])}`,
        `确认座舱配置在实车上的位置与工作状态${annotate(specs, [
          ['天窗类型', 'sunroof'],
          ['电动尾门', 'powerTailgate'],
          ['车载冰箱', 'fridge'],
          ['手机无线充电', 'wirelessCharging'],
          ['音响品牌', 'audioBrand'],
          ['扬声器数量', 'speakerCount'],
        ])}`,
        `确认辅助驾驶硬件与功能在实车上的可用情况${annotate(specs, [
          ['辅助驾驶级别', 'adasLevel'],
          ['激光雷达数量', 'lidarCount'],
          ['车外摄像头数量', 'cameraCount'],
          ['毫米波雷达数量', 'radarCount'],
          ['高速领航辅助', 'highwayNoa'],
          ['城市领航辅助', 'cityNoa'],
        ])}`,
      ],
    },
    {
      key: 'price',
      title: '价格与权益',
      items: [
        `核对 ${fullName} 的官方指导价与到店报价构成${annotate(specs, [['厂商指导价', 'price']])}`,
        '记录保险、上牌、金融与置换等费用项目，并确认各项为可选项',
        '确认质保期限、三电质保与保养政策，以及官方充电或安装权益的适用条件',
        `确认在售年款与预计交付周期${annotate(specs, [['年款', 'year']])}`,
      ],
    },
  ];
}
