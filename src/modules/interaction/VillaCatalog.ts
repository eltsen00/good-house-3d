import { bathCeilings } from '../character/FixtureLayout';
import { vanityLayout } from '../../core/environment/VanityLayout';

// The asset hierarchy remains untouched. A single semantic item can cover
// several exported nodes, or just part of a mesh batched by material.
export type Control = 'treadmill' | 'meal' | 'rack' | 'window' | 'wallSwitch' | 'lamp' | 'curtain' | 'solar' | 'battery' | 'rain'
  | 'smoke' | 'resident' | 'alarm' | 'entry' | 'door' | 'roomLight' | 'drape' | 'tv' | 'ac' | 'tap' | 'fridge' | 'cupboard' | 'drawer' | 'hood' | 'mirror' | 'fan';
export type Extent = readonly [number, number, number, number, number, number];
export interface VillaItem {
  id: string;
  room: string;
  title: string;
  control?: Control;
  bounds?: Extent;
  source: string;
}

export const villaItems = new Map<string, VillaItem>();
export const byNode = new Map<string, VillaItem>();
function room(label: string) {
  return (key: string, title: string, control?: Control, bounds?: Extent, aliases: string[] = []) => {
    const item = { id: 'villa:' + key, source: key, room: label, title, control, bounds };
    villaItems.set(item.id, item);
    for (const name of [key, ...aliases]) byNode.set(name, item);
    return item;
  };
}

const living = room('一楼 · 客厅');
living('Living_TV', '电视', 'tv', [3.42,.88,-.54,5.28,2.04,-.35]);
living('Core_LivingAC', '空调', 'ac');
living('Living_MediaConsole', '电视柜');
living('Living_Sofa_Main_1_Curated', '弧形沙发', undefined, [3.24,.1,2.78,5.46,.97,3.83],
  ['Living_Sofa_Main_1', 'Core_Living_Cushions']);
living('Living_CoffeeTable_Curated', '茶几', undefined, undefined, ['Living_CoffeeTable']);
living('Living_Plant_Curated', '桌面盆栽');
living('Living_Vase_Curated', '花瓶', undefined, [3.86,.49,1.42,4.19,1.28,1.75]);
living('Sideboard', '窗边柜', undefined, [6.25,.05,.51,6.98,.87,2.78]);
living('Living_Wall_Switch','客厅墙壁开关','wallSwitch',[2.24,1.15,-.54,2.40,1.31,-.48]);
living('Light_LivingRoom', '客厅吊灯', 'lamp', [3.48,2.98,1.34,5.12,3.3,2.6]);
living('Curtain_LivingRoom', '客厅窗帘', 'curtain', [2.07,.06,5.4,7.23,3.1,5.64], ['Core_LivingCurtain']);
living('Window_LivingRoom_Frame', '南侧落地窗', 'window', [2.03,.13,5.76,7.27,3.11,5.99],
  ['Window_LivingRoom_Glass', 'Window_LivingRoom_Sliding']);
living('Window_East_1', '东侧双扇窗', undefined, [7.22,.54,2.66,7.30,2.6,4.25]);
living('Window_Narrow_1', '东侧窄窗', undefined, [7.22,.54,.38,7.30,2.6,1.18]);
room('一楼 · 玄关')('Entry_Door', '入户门', 'door', undefined, ['Entry_Detail','Entry_Door_Glass']);
room('一楼 · 玄关')('Entry_ShoeCabinet', '玄关鞋柜');
room('一楼 · 玄关')('Entry_Bench', '换鞋凳');
room('一楼 · 玄关')('Sensor_Door_Entry', '门磁传感器', 'entry');
room('一楼 · 门廊')('Light_Porch', '雨棚顶灯');
room('一楼 · 门廊')('Light_Entry_Vertical_L', '入口灯带');
room('一楼 · 门廊')('Light_Entry_Vertical_R', '入口灯带');
const kitchen = room('一楼 · 厨房');
room('一楼 · 餐厅')('DinnerBell','开饭铃','meal');
for(const [i,label] of ['一楼 · 庭院','二楼 · 西阳台','三楼 · 南阳台','屋顶 · 花园'].entries()){
  room(label)('Drying_'+(i+1),'折叠晾衣架','rack');
}
kitchen('Kitchen_Fridge', '冰箱冷藏室','fridge',[-7,.66,-5.5,-6.11,2.28,-4.56]);
kitchen('ColdDrawer', '冷冻抽屉','drawer');
kitchen('Kitchen_Hood', '抽油烟机','hood',[-3.9,1.78,-5.56,-2.82,2.36,-4.89]);
kitchen('SideCupboard_L','备餐吊柜 · 左','cupboard');
kitchen('SideCupboard','备餐吊柜 · 中','cupboard');
kitchen('SideCupboard_R','备餐吊柜 · 右','cupboard');
kitchen('UnderSink','水槽下柜','drawer');
for(let i=0;i<4;i++) kitchen('PrepDoor_'+i,'备餐地柜 · '+(i+1),'cupboard');
for (const col of [0,3,4,5]) for (let row=0;row<3;row++) {
  kitchen('Drawer_'+col+'_'+row, ['餐具','碗碟','储物'][row]+'抽屉','drawer');
}
kitchen('Kitchen_Stove', '灶台', undefined, [-3.84,.93,-5.5,-2.87,1.23,-4.87]);
kitchen('Sink', '洗菜池', undefined, [-5.64,.76,-5.45,-4.59,.97,-4.94]);
kitchen('Tap', '水龙头', 'tap', [-5.17,.945,-5.52,-5.01,1.4,-5.14]);
kitchen('Kitchen_Island', '备餐柜', undefined, [-7.03,.05,-3.46,-6.34,.95,-1.58], ['Kitchen_Island_Top']);
kitchen('Kitchen_BackCabinets', '橱柜与操作台', undefined, [-6.09,.05,-5.57,-2.48,.96,-4.86]);
kitchen('UpperCabinet', '吊柜', undefined, [-4.28,2.33,-5.56,-2.47,2.9,-5.12]);
kitchen('Window_Kitchen', '厨房外窗');
kitchen('Light_Kitchen', '厨房灯','roomLight');
kitchen('Sensor_Fire_Kitchen', '烟感报警器', 'smoke');
room('一楼 · 走廊')('Alarm_Beacon_Hall', '声光报警器', 'alarm');
const dining = room('一楼 · 餐厅');
dining('Dining_Table_Top', '餐桌', undefined, [-5.88,.05,-1.88,-3.62,1.22,-.90]);
dining('Light_Dining', '餐厅吊灯','roomLight',[-5.64,1.94,-1.49,-3.86,2.28,-1.29]);
for (const z of [-2.19,-.59]) for (const x of [-5.45,-4.75,-4.05]) {
  dining('Chair_' + x + '_' + z, '餐椅', undefined, [x-.31,.05,z-.35,x+.31,1.02,z+.35]);
}

const wardrobes: Record<string, readonly [number,number,number,number]> = {
  '1F_Senior': [2.75,-1.50,5.26,-.93], '2F_A': [-6.97,-1.16,-4.53,-.59],
  '2F_B': [1.75,-1.38,3.35,-.81], '2F_C': [3.65,-1.38,5.20,-.81],
  '3F_Master': [-6.97,-.59,-4.53,-.02], '3F_Guest': [1.51,-1.27,3.11,-.70],
};
for (const [key, label, base] of [
  ['1F_Senior', '一楼 · 老人房', 0], ['2F_A', '二楼 · 西卧', 3.6],
  ['2F_B', '二楼 · 中卧', 3.6], ['2F_C', '二楼 · 东卧', 3.6],
  ['3F_Master', '三楼 · 男孩房', 6.9], ['3F_Guest', '三楼 · 女孩房', 6.9],
] as const) {
  const bed = room(label);
  bed('Core_Bedding_' + key, '卧床');
  bed('Curtain_Bedroom_' + key, '卧室窗帘','drape');
  bed('Door_Bedroom_' + key, '卧室门','door');
  const east = key === '1F_Senior' || key === '2F_C';
  bed('Window_Bedroom_' + key, '卧室外窗', undefined,
    east ? [7.22,base+.54,-3.44,7.30,base+2.6,-1.02] : undefined);
  const fixture = key === '3F_Master' ? 'Light_Master_Suite' : 'Light_Bedroom_' + key;
  bed(fixture, '卧室灯具','roomLight');
  const [x,z,right,back] = wardrobes[key]!;
  bed('Wardrobe_' + key, '衣柜', undefined, [x,base+.05,z,right,base+2.53,back]);
}
for (const [id, label] of [['Senior','一楼 · 卫生间'], ['East','二楼 · 家庭浴室'], ['Main','三楼 · 卫生间']] as const) {
  const bath = room(label);
  const lamp=bathCeilings.find(l=>l.name===id)!;
  bath('Light_Bath_'+id,'浴室顶灯','roomLight',
    [lamp.x-.15,lamp.y-.04,lamp.z[0]-.15,lamp.x+.15,lamp.y+.15,lamp.z[0]+.15]);
  bath('Door_Bath_' + id, '卫生间门','door');
  const { x,y,z,facing } = vanityLayout.find(insert => insert.name === id)!;
  bath('Bath_Mirror_' + id, '浴镜与镜前灯', 'mirror', [x-.05,y-.40,z-.40,x+.05,y+.40,z+.40]);
  bath('Bath_Vanity_' + id, '洗手台', undefined,
    [Math.min(x,x+.61*facing),y-1.56,z-.49, Math.max(x,x+.61*facing),y-.31,z+.49]);
  bath('Toilet_'+id,'坐便器');
  bath('Fan_' + id, '换气扇','fan');
  bath('Shower_Glass_' + id, '淋浴隔断');
}
room('二楼 · 家庭浴室')('Family_Bathtub','亲子浴缸');
const family = room('二楼 · 家庭厅');
family('Family_Lounge_TV', '电视','tv');
family('Family_Lounge_Console', '电视柜');
family('Core_Family_Seating', '三人沙发');
family('Family_Table', '茶几', undefined, [3.24,3.65,1.36,4.46,4.16,1.92]);
family('Core_Family_Ceiling', '家庭厅吸顶灯','roomLight');
family('Door_Balcony_FamilyRoom', '阳台门','door');
family('Window_FamilyRoom_Frame', '南侧落地窗', undefined, undefined, ['Window_FamilyRoom_Glass']);
family('Window_East_2', '东侧双扇窗', undefined, [7.22,4.14,2.66,7.30,6.2,4.25]);
family('Window_Narrow_2', '东侧窄窗', undefined, [7.22,4.14,.38,7.30,6.2,1.18]);
family('Curtain_Floor_02', '南侧窗帘','drape',[.50,3.645,5.32,7.22,6.57,5.54]);
room('二楼 · 学习区')('Study_Drape', '南侧窗帘','drape',[-6.72,3.645,5.32,-.80,6.57,5.54]);
room('二楼 · 学习区')('Study_Desk_2F', '书桌');
room('二楼 · 学习区')('Window_Bedroom_2F_West_Frame', '西侧落地窗', undefined, undefined, ['Window_Bedroom_2F_West_Glass']);
room('二楼 · 学习区')('Door_Balcony_Bedroom_2F_West', '阳台门','door');
room('二楼 · 学习区')('Light_StudyDesk','学习区台灯','roomLight');
room('三楼 · 健身区')('Treadmill','跑步机','treadmill');
const third = room('三楼 · 休闲厅');
third('Core_MultiFunction_Seating', '双人沙发');
third('MultiFunction_Lounge_Table', '茶几');
room('三楼 · 阳光书房')('Light_Reading','书房灯','roomLight');
third('Light_MultiFunction', '吸顶灯','roomLight');
third('Curtain_Floor_03', '南侧窗帘','drape');
third('Door_Balcony_MasterSuite', '阳台门','door');
third('Window_MasterSuite_Frame', '南侧落地窗', undefined, undefined, ['Window_MasterSuite_Glass']);
third('Door_GardenRoom','东露台玻璃门','door');
third('Door_SkyLounge', '阳光书房推拉门','door');
third('SkyLounge_Drapes', '露台窗帘');
third('Window_SkyLounge', '阅读区玻璃隔断',undefined,[4.41,6.918,-.066,6.426,9.823,.02]);
third('Window_SkyLounge_East', '东侧外窗');
third('Reading_Library', '书架');
third('Reading_Lounge', '阅读座椅');
room('三楼 · 露台')('Loggia_Lounge', '户外桌椅');
room('三楼 · 洗衣区')('Washer_Bath', '洗衣机');
room('三楼 · 洗衣区')('Laundry_Bank', '洗衣柜');

const garage = room('一楼 · 车库');
garage('Garage_Car_01', '汽车', undefined, undefined, ['Garage_Car_Body']);
garage('Door_Garage_Internal', '车库内门','door');
garage('Garage_Door_Main', '车库大门', 'door', undefined, ['Garage_Door_Slats']);
garage('EV_Charger_Garage', '充电桩', undefined, undefined, ['EV_Charger_Glow']);
garage('Garage_ToolCabinet', '工具柜');
garage('Light_Garage', '车库灯');
const patio = room('庭院 · 会客区');
patio('Planter_Window','窗下花坛',undefined,[5.81,-.08,6.07,6.66,.56,6.73]);
patio('Planter_East','东侧花坛',undefined,[8.16,-.3,8.64,9.08,.21,10.56]);
room('庭院 · 车道')('Planter_West','车道花坛',undefined,[-10.35,-.03,8.06,-9.65,.47,12.96]);
patio('PatioSofa','户外长椅',undefined,[1.65,-.3,7.98,4.11,.59,8.88]);
patio('PatioTable','户外茶几',undefined,[2.25,-.3,9.28,3.51,.23,9.95]);
patio('PatioWest','单人椅',undefined,[1.65,-.3,10.35,2.58,.59,11.23]);
patio('PatioEast','单人椅',undefined,[3.18,-.3,10.35,4.11,.59,11.23]);
room('庭院 · 车道')('Core_DrivewayCar', '汽车', undefined, undefined, ['Driveway_Car_02']);
room('庭院 · 后院')('Terrace_Dining_Furniture', '户外餐桌椅');
room('屋顶 · 楼梯间')('Door_Roof', '屋顶推拉门','door');
room('屋顶 · 露台')('Roof_Terrace_Lounge', '露台桌椅');
room('屋顶 · 露台')('Light_Roof_Terrace_Cove', '檐下灯带');
room('屋顶 · 能源区')('SolarPanel_Roof', '光伏阵列', 'solar', undefined, ['SolarCell_Grid','PV_Modules','PV_Supports']);
const east = room('庭院 · 东侧');
east('Battery_Storage', '储能柜', 'battery', undefined, ['Battery_Display']);
east('Inverter_East', '逆变器', 'battery', undefined, ['Inverter_Display']);
east('Rainwater_Tank', '储水箱', 'rain', undefined, ['Rainwater_Level','Rainwater_Filter_Inlet']);
east('RainPipe_East', '雨水管道', 'rain');
east('Garden_Tap', '庭院水龙头', 'rain');
east('Garden_Bed_1', '灌溉菜床', 'rain');
east('Garden_Bed_2', '灌溉菜床', 'rain');
room('人物 · 安全')('Character_Resident', '居家居民', 'resident');
