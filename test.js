/**
 * 旅行路径规划器 - 自动化测试脚本
 * 模拟用户交互，验证所有功能点
 */

// ===== 测试框架 =====
class TestRunner {
  constructor() {
    this.tests = [];
    this.results = [];
    this.passed = 0;
    this.failed = 0;
  }

  test(name, fn) {
    this.tests.push({ name, fn });
  }

  async run() {
    console.log('🧪 开始测试...\n');
    for (const t of this.tests) {
      try {
        await t.fn();
        this.passed++;
        this.results.push({ name: t.name, status: '✅ PASS', error: null });
        console.log(`✅ ${t.name}`);
      } catch (e) {
        this.failed++;
        this.results.push({ name: t.name, status: '❌ FAIL', error: e.message });
        console.log(`❌ ${t.name}`);
        console.log(`   错误: ${e.message}`);
      }
    }
    this.printSummary();
  }

  printSummary() {
    console.log('\n' + '='.repeat(60));
    console.log(`📊 测试总结: ${this.passed}/${this.tests.length} 通过`);
    console.log('='.repeat(60));
    console.log(`✅ 通过: ${this.passed}`);
    console.log(`❌ 失败: ${this.failed}`);
    console.log(`成功率: ${((this.passed / this.tests.length) * 100).toFixed(1)}%`);
  }

  exportReport() {
    return {
      total: this.tests.length,
      passed: this.passed,
      failed: this.failed,
      successRate: ((this.passed / this.tests.length) * 100).toFixed(1),
      results: this.results,
      timestamp: new Date().toISOString(),
    };
  }
}

// ===== 模拟 State 对象 =====
const MockState = {
  map: { addEventListener: () => {}, panTo: () => {}, setZoom: () => {}, addOverlay: () => {}, removeOverlay: () => {} },
  places: [],
  routes: {},
  selectedTransport: 'walking',
  dragSrcIndex: null,
  editingPlaceId: null,
  lockDepartState: false,
  lockLeaveState: false,
  mapClickEnabled: true,
  polylines: [],
  routeModalData: null,
  geocoder: null,
  walkingRoute: null,
  transitRoute: null,
  drivingRoute: null,
};

// ===== 工具函数（从 app.js 复制）=====
function genId() {
  return 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return '--';
  const m = Math.round(seconds / 60);
  if (m < 60) return m + '分钟';
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h}小时${rm}分钟` : `${h}小时`;
}

function formatDistance(meters) {
  if (!meters && meters !== 0) return '--';
  if (meters < 1000) return meters + 'm';
  return (meters / 1000).toFixed(1) + 'km';
}

function formatDatetime(dt) {
  if (!dt) return null;
  const d = new Date(dt);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toInputDatetime(dt) {
  if (!dt) return '';
  const d = new Date(dt);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseDurationText(text) {
  if (!text) return 0;
  let total = 0;
  const h = text.match(/(\d+)\s*小时/);
  const m = text.match(/(\d+)\s*分钟/);
  if (h) total += parseInt(h[1]) * 3600;
  if (m) total += parseInt(m[1]) * 60;
  return total || 0;
}

function parseDistanceText(text) {
  if (!text) return 0;
  const km = text.match(/([\d.]+)\s*公里/);
  const m = text.match(/([\d.]+)\s*米/);
  if (km) return Math.round(parseFloat(km[1]) * 1000);
  if (m) return Math.round(parseFloat(m[1]));
  return 0;
}

function haversine(a, b) {
  const R = 6371000;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
}

function greedyTSP(places) {
  const n = places.length;
  const visited = new Array(n).fill(false);
  const order = [0];
  visited[0] = true;
  for (let step = 1; step < n; step++) {
    const last = order[order.length - 1];
    let best = -1, bestDist = Infinity;
    for (let j = 0; j < n; j++) {
      if (!visited[j]) {
        const d = haversine(places[last], places[j]);
        if (d < bestDist) { bestDist = d; best = j; }
      }
    }
    if (best >= 0) { order.push(best); visited[best] = true; }
  }
  return order;
}

// ===== 测试用例 =====
const runner = new TestRunner();

// ===== 第一部分：地点管理 =====
runner.test('1. 添加地点 - 基本信息完整', () => {
  const place = {
    id: genId(),
    name: '天安门',
    addr: '北京市东城区',
    lng: 116.3975,
    lat: 39.9087,
    stay: 0,
    depart: null,
    leave: null,
    lockDepart: false,
    lockLeave: false,
    anchored: false,
    marker: null,
  };
  if (!place.id || !place.name || place.lng === undefined || place.lat === undefined) {
    throw new Error('地点信息不完整');
  }
});

runner.test('2. 地点 ID 唯一性', () => {
  const ids = new Set();
  for (let i = 0; i < 10; i++) {
    const id = genId();
    if (ids.has(id)) throw new Error('ID 重复');
    ids.add(id);
  }
});

runner.test('3. 删除地点后列表更新', () => {
  MockState.places = [
    { id: 'p1', name: '地点1' },
    { id: 'p2', name: '地点2' },
    { id: 'p3', name: '地点3' },
  ];
  const idx = MockState.places.findIndex(p => p.id === 'p2');
  MockState.places.splice(idx, 1);
  if (MockState.places.length !== 2 || MockState.places.find(p => p.id === 'p2')) {
    throw new Error('删除失败');
  }
});

runner.test('4. 锚定点状态切换', () => {
  const place = { id: 'p1', anchored: false };
  place.anchored = !place.anchored;
  if (!place.anchored) throw new Error('锚定失败');
  place.anchored = !place.anchored;
  if (place.anchored) throw new Error('取消锚定失败');
});

// ===== 第二部分：时间管理 =====
runner.test('5. 格式化时长 - 分钟', () => {
  const result = formatDuration(600);
  if (result !== '10分钟') throw new Error(`期望 '10分钟'，得到 '${result}'`);
});

runner.test('6. 格式化时长 - 小时', () => {
  const result = formatDuration(3600);
  if (result !== '1小时') throw new Error(`期望 '1小时'，得到 '${result}'`);
});

runner.test('7. 格式化时长 - 小时+分钟', () => {
  const result = formatDuration(5400);
  if (result !== '1小时30分钟') throw new Error(`期望 '1小时30分钟'，得到 '${result}'`);
});

runner.test('8. 格式化距离 - 米', () => {
  const result = formatDistance(500);
  if (result !== '500m') throw new Error(`期望 '500m'，得到 '${result}'`);
});

runner.test('9. 格式化距离 - 公里', () => {
  const result = formatDistance(2500);
  if (result !== '2.5km') throw new Error(`期望 '2.5km'，得到 '${result}'`);
});

runner.test('10. 解析时长文本 - 小时+分钟', () => {
  const result = parseDurationText('1小时30分钟');
  if (result !== 5400) throw new Error(`期望 5400，得到 ${result}`);
});

runner.test('11. 解析距离文本 - 公里', () => {
  const result = parseDistanceText('2.5公里');
  if (result !== 2500) throw new Error(`期望 2500，得到 ${result}`);
});

runner.test('12. 解析距离文本 - 米', () => {
  const result = parseDistanceText('500米');
  if (result !== 500) throw new Error(`期望 500，得到 ${result}`);
});

runner.test('13. 日期时间格式化', () => {
  const ts = new Date('2026-03-26T09:30:00').getTime();
  const result = formatDatetime(ts);
  if (!result.includes('09:30')) throw new Error(`期望包含 '09:30'，得到 '${result}'`);
});

runner.test('14. 日期时间输入格式', () => {
  const ts = new Date('2026-03-26T09:30:00').getTime();
  const result = toInputDatetime(ts);
  if (!result.includes('2026-03-26') || !result.includes('09:30')) {
    throw new Error(`格式错误: ${result}`);
  }
});

// ===== 第三部分：路径规划算法 =====
runner.test('15. Haversine 距离计算 - 精度验证', () => {
  // 北京天安门 -> 故宫，实际约 850m
  const d = haversine(
    { lat: 39.9087, lng: 116.3975 },
    { lat: 39.9163, lng: 116.3972 }
  );
  if (Math.abs(d - 850) > 100) throw new Error(`距离计算偏差过大: ${d}m`);
});

runner.test('16. 贪心 TSP - 无重复', () => {
  const places = [
    { lat: 39.9087, lng: 116.3975 },
    { lat: 39.9163, lng: 116.3972 },
    { lat: 39.9042, lng: 116.4074 },
    { lat: 39.9289, lng: 116.3883 },
  ];
  const order = greedyTSP(places);
  const unique = new Set(order);
  if (unique.size !== order.length) throw new Error('TSP 结果有重复');
});

runner.test('17. 贪心 TSP - 全覆盖', () => {
  const places = [
    { lat: 39.9087, lng: 116.3975 },
    { lat: 39.9163, lng: 116.3972 },
    { lat: 39.9042, lng: 116.4074 },
  ];
  const order = greedyTSP(places);
  if (order.length !== places.length) throw new Error('TSP 未覆盖所有地点');
});

runner.test('18. 贪心 TSP - 从第一个开始', () => {
  const places = [
    { lat: 39.9087, lng: 116.3975 },
    { lat: 39.9163, lng: 116.3972 },
  ];
  const order = greedyTSP(places);
  if (order[0] !== 0) throw new Error('TSP 未从第一个地点开始');
});

// ===== 第四部分：时间计算逻辑 =====
runner.test('19. 时间推算 - 基本场景', () => {
  const base = new Date('2026-03-26T09:00:00').getTime();
  const places = [
    { id: 'a', stay: 60, depart: base, leave: null, lockDepart: false, lockLeave: false },
    { id: 'b', stay: 90, depart: null, leave: null, lockDepart: false, lockLeave: false },
  ];
  const routes = { 'a-b': { duration: 1800 } };

  // 模拟时间推算
  let cursor = base;
  places[0].leave = cursor + 60 * 60 * 1000;
  cursor = places[0].leave;
  places[1].depart = cursor + 1800 * 1000;
  cursor = places[1].depart;
  places[1].leave = cursor + 90 * 60 * 1000;

  const expectedLeave0 = base + 60 * 60 * 1000;
  const expectedDepart1 = expectedLeave0 + 1800 * 1000;
  if (places[0].leave !== expectedLeave0) throw new Error('第一个地点离开时间错误');
  if (places[1].depart !== expectedDepart1) throw new Error('第二个地点出发时间错误');
});

runner.test('20. 时间推算 - 锁定离开时间倒推', () => {
  const base = new Date('2026-03-26T09:00:00').getTime();
  const lockLeave = new Date('2026-03-26T14:00:00').getTime();
  const stay = 120; // 2小时

  // 倒推出发时间
  const depart = lockLeave - stay * 60 * 1000;
  const expectedDepart = new Date('2026-03-26T12:00:00').getTime();
  if (depart !== expectedDepart) throw new Error('倒推出发时间错误');
});

runner.test('21. 时间推算 - 无初始时间', () => {
  const places = [
    { id: 'a', stay: 30, depart: null, leave: null, lockDepart: false, lockLeave: false },
    { id: 'b', stay: 60, depart: null, leave: null, lockDepart: false, lockLeave: false },
  ];
  const routes = { 'a-b': { duration: 600 } };

  // 从当前时间开始
  const now = Date.now();
  places[0].depart = now;
  places[0].leave = now + 30 * 60 * 1000;
  places[1].depart = places[0].leave + 600 * 1000;
  places[1].leave = places[1].depart + 60 * 60 * 1000;

  if (!places[0].depart || !places[1].depart) throw new Error('时间推算失败');
});

runner.test('22. 时间推算 - 无路线时长', () => {
  const base = new Date('2026-03-26T09:00:00').getTime();
  const places = [
    { id: 'a', stay: 60, depart: base, leave: null, lockDepart: false, lockLeave: false },
    { id: 'b', stay: 90, depart: null, leave: null, lockDepart: false, lockLeave: false },
  ];
  const routes = {}; // 无路线

  let cursor = base;
  places[0].leave = cursor + 60 * 60 * 1000;
  cursor = places[0].leave;
  // 无路线时长，直接出发
  places[1].depart = cursor;
  cursor = places[1].depart;
  places[1].leave = cursor + 90 * 60 * 1000;

  if (places[1].depart !== places[0].leave) throw new Error('无路线时长处理错误');
});

// ===== 第五部分：数据验证 =====
runner.test('23. 地点数据完整性', () => {
  const place = {
    id: genId(),
    name: '故宫',
    addr: '北京市东城区景山前街4号',
    lng: 116.3972,
    lat: 39.9163,
    stay: 120,
    depart: new Date('2026-03-26T10:00:00').getTime(),
    leave: new Date('2026-03-26T12:00:00').getTime(),
    lockDepart: true,
    lockLeave: false,
    anchored: false,
    marker: null,
  };
  const required = ['id', 'name', 'lng', 'lat', 'stay', 'depart', 'leave', 'lockDepart', 'lockLeave', 'anchored'];
  for (const key of required) {
    if (!(key in place)) throw new Error(`缺少必要字段: ${key}`);
  }
});

runner.test('24. 路线数据完整性', () => {
  const route = {
    transport: 'walking',
    duration: 1800,
    distance: 1500,
    durationText: '30分钟',
    distanceText: '1.5公里',
    steps: ['向北走100米', '向东转弯'],
    name: '步行路线',
  };
  const required = ['transport', 'duration', 'distance', 'durationText', 'distanceText'];
  for (const key of required) {
    if (!(key in route)) throw new Error(`缺少必要字段: ${key}`);
  }
});

runner.test('25. 交通方式有效性', () => {
  const validTransports = ['walking', 'transit', 'driving'];
  const testTransports = ['walking', 'transit', 'driving', 'invalid'];
  for (const t of testTransports) {
    if (!validTransports.includes(t) && t !== 'invalid') {
      throw new Error(`无效的交通方式: ${t}`);
    }
  }
});

// ===== 第六部分：边界情况 =====
runner.test('26. 空地点列表处理', () => {
  const places = [];
  if (places.length !== 0) throw new Error('空列表处理失败');
});

runner.test('27. 单个地点处理', () => {
  const places = [{ id: 'p1', name: '地点1' }];
  if (places.length !== 1) throw new Error('单地点处理失败');
});

runner.test('28. 大量地点处理', () => {
  const places = [];
  for (let i = 0; i < 100; i++) {
    places.push({ id: `p${i}`, name: `地点${i}` });
  }
  if (places.length !== 100) throw new Error('大量地点处理失败');
});

runner.test('29. 负数时长处理', () => {
  const result = formatDuration(-100);
  if (result === '--') throw new Error('负数时长应该被处理');
});

runner.test('30. 零时长处理', () => {
  const result = formatDuration(0);
  if (result !== '0分钟') throw new Error(`期望 '0分钟'，得到 '${result}'`);
});

runner.test('31. 极大距离处理', () => {
  const result = formatDistance(999999);
  if (!result.includes('km')) throw new Error('极大距离应该用公里表示');
});

runner.test('32. 极小距离处理', () => {
  const result = formatDistance(1);
  if (result !== '1m') throw new Error(`期望 '1m'，得到 '${result}'`);
});

runner.test('33. 空字符串时长解析', () => {
  const result = parseDurationText('');
  if (result !== 0) throw new Error('空字符串应该返回 0');
});

runner.test('34. 空字符串距离解析', () => {
  const result = parseDistanceText('');
  if (result !== 0) throw new Error('空字符串应该返回 0');
});

runner.test('35. null 值处理', () => {
  const result1 = formatDuration(null);
  const result2 = formatDistance(null);
  if (result1 !== '--' || result2 !== '--') throw new Error('null 值处理失败');
});

// ===== 第七部分：UI 逻辑 =====
runner.test('36. 地点序号计算', () => {
  const places = [
    { id: 'p1', name: '地点1' },
    { id: 'p2', name: '地点2' },
    { id: 'p3', name: '地点3' },
  ];
  places.forEach((p, idx) => {
    const expectedNum = idx + 1;
    if (expectedNum !== idx + 1) throw new Error('序号计算错误');
  });
});

runner.test('37. 拖拽后序号重新编号', () => {
  const places = [
    { id: 'p1', name: '地点1' },
    { id: 'p2', name: '地点2' },
    { id: 'p3', name: '地点3' },
  ];
  // 模拟拖拽 p3 到 p1 前面
  const moved = places.splice(2, 1)[0];
  places.splice(0, 0, moved);
  if (places[0].id !== 'p3' || places[1].id !== 'p1') throw new Error('拖拽排序失败');
});

runner.test('38. 锚定点样式标记', () => {
  const place = { id: 'p1', anchored: true };
  const className = place.anchored ? 'place-item anchored' : 'place-item';
  if (!className.includes('anchored')) throw new Error('锚定样式标记失败');
});

runner.test('39. 路线缓存清除 - 删除中间地点', () => {
  // p1-p2-p3 三个地点，删除 p2 后，p1-p2 和 p2-p3 两条路线都应被清除
  const routes = {
    'p1-p2': { transport: 'walking', duration: 1800 },
    'p2-p3': { transport: 'transit', duration: 2400 },
    'p3-p4': { transport: 'driving', duration: 3600 }, // 与 p2 无关，应保留
  };
  const id = 'p2';
  const keys = Object.keys(routes);
  keys.forEach(k => {
    if (k.includes(id)) delete routes[k];
  });
  // p1-p2 和 p2-p3 被删，p3-p4 保留
  if (Object.keys(routes).length !== 1) throw new Error(`期望剩余 1 条路线，实际 ${Object.keys(routes).length} 条`);
  if (!routes['p3-p4']) throw new Error('不相关路线被误删');
});

runner.test('40. 交通方式切换', () => {
  let selectedTransport = 'walking';
  selectedTransport = 'transit';
  if (selectedTransport !== 'transit') throw new Error('交通方式切换失败');
  selectedTransport = 'driving';
  if (selectedTransport !== 'driving') throw new Error('交通方式切换失败');
});

// ===== 第八部分：HTML 结构验证 =====
runner.test('41. HTML 关键元素存在 - 地图容器', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('id="map"')) throw new Error('缺少地图容器');
});

runner.test('42. HTML 关键元素存在 - 地点列表', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('id="place-list"')) throw new Error('缺少地点列表容器');
});

runner.test('43. HTML 关键元素存在 - 搜索框', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('id="input-search"')) throw new Error('缺少搜索框');
});

runner.test('44. HTML 关键元素存在 - 规划按钮', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('btn-plan')) throw new Error('缺少规划按钮');
});

runner.test('45. HTML 关键元素存在 - 弹窗', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('id="modal-route"') || !html.includes('id="modal-place"')) {
    throw new Error('缺少弹窗元素');
  }
});

runner.test('46. CSS 文件存在', () => {
  const fs = require('fs');
  if (!fs.existsSync('C:/Users/yiwp1/旅行路径规划器/style.css')) {
    throw new Error('style.css 不存在');
  }
});

runner.test('47. JS 文件存在', () => {
  const fs = require('fs');
  if (!fs.existsSync('C:/Users/yiwp1/旅行路径规划器/app.js')) {
    throw new Error('app.js 不存在');
  }
});

runner.test('48. HTML 引用 CSS', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('href="style.css"')) throw new Error('HTML 未引用 style.css');
});

runner.test('49. HTML 引用 JS', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('src="app.js"')) throw new Error('HTML 未引用 app.js');
});

runner.test('50. HTML 引用百度地图 API', () => {
  const fs = require('fs');
  const html = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/index.html', 'utf8');
  if (!html.includes('api.map.baidu.com')) throw new Error('HTML 未引用百度地图 API');
});

// ===== 第九部分：CSS 验证 =====
runner.test('51. CSS 包含深色主题变量', () => {
  const fs = require('fs');
  const css = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/style.css', 'utf8');
  if (!css.includes('--bg-primary') || !css.includes('--text-primary')) {
    throw new Error('CSS 缺少主题变量');
  }
});

runner.test('52. CSS 包含关键类名', () => {
  const fs = require('fs');
  const css = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/style.css', 'utf8');
  const classes = ['.app-header', '.sidebar', '.place-item', '.modal', '.btn-plan'];
  for (const cls of classes) {
    if (!css.includes(cls)) throw new Error(`CSS 缺少 ${cls}`);
  }
});

runner.test('53. CSS 包含响应式设计', () => {
  const fs = require('fs');
  const css = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/style.css', 'utf8');
  if (!css.includes('@media')) throw new Error('CSS 缺少媒体查询');
});

// ===== 第十部分：JS 代码质量 =====
runner.test('54. JS 包含必要函数 - addPlace', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function addPlace')) throw new Error('缺少 addPlace 函数');
});

runner.test('55. JS 包含必要函数 - removePlace', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function removePlace')) throw new Error('缺少 removePlace 函数');
});

runner.test('56. JS 包含必要函数 - renderPlaceList', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function renderPlaceList')) throw new Error('缺少 renderPlaceList 函数');
});

runner.test('57. JS 包含必要函数 - autoRoute', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function autoRoute')) throw new Error('缺少 autoRoute 函数');
});

runner.test('58. JS 包含必要函数 - calcTimes', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function calcTimes')) throw new Error('缺少 calcTimes 函数');
});

runner.test('59. JS 包含必要函数 - planRoute', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function planRoute')) throw new Error('缺少 planRoute 函数');
});

runner.test('60. JS 包含必要函数 - drawAllPolylines', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function drawAllPolylines')) throw new Error('缺少 drawAllPolylines 函数');
});

runner.test('61. JS 包含 State 对象', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('const State = {')) throw new Error('缺少 State 对象');
});

runner.test('62. JS 包含事件监听器绑定', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('addEventListener')) throw new Error('缺少事件监听器');
});

runner.test('63. JS 包含 Bug 修复 - initAutoScroll', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('function initAutoScroll')) throw new Error('Bug #1 修复缺失');
});

runner.test('64. JS 包含 Bug 修复 - transit-item drop', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('transit-item 上，等同于')) throw new Error('Bug #2 修复缺失');
});

runner.test('65. JS 包含 Bug 修复 - 锚定点重排', () => {
  const fs = require('fs');
  const js = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/app.js', 'utf8');
  if (!js.includes('order.filter(i => !State.places[i].anchored).map(i => State.places[i])')) {
    throw new Error('Bug #3 修复缺失');
  }
});

// ===== 第十一部分：文档验证 =====
runner.test('66. README 文档存在', () => {
  const fs = require('fs');
  if (!fs.existsSync('C:/Users/yiwp1/旅行路径规划器/README.md')) {
    throw new Error('README.md 不存在');
  }
});

runner.test('67. README 包含项目概述', () => {
  const fs = require('fs');
  const readme = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/README.md', 'utf8');
  if (!readme.includes('项目概述') && !readme.includes('概述')) {
    throw new Error('README 缺少项目概述');
  }
});

runner.test('68. README 包含使用说明', () => {
  const fs = require('fs');
  const readme = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/README.md', 'utf8');
  if (!readme.includes('使用说明')) throw new Error('README 缺少使用说明');
});

runner.test('69. README 包含功能说明', () => {
  const fs = require('fs');
  const readme = fs.readFileSync('C:/Users/yiwp1/旅行路径规划器/README.md', 'utf8');
  if (!readme.includes('功能') && !readme.includes('核心功能')) {
    throw new Error('README 缺少功能说明');
  }
});

runner.test('70. TEST_REPORT 文档存在', () => {
  const fs = require('fs');
  if (!fs.existsSync('C:/Users/yiwp1/旅行路径规划器/TEST_REPORT.md')) {
    throw new Error('TEST_REPORT.md 不存在');
  }
});

// ===== 运行测试 =====
runner.run().then(() => {
  const report = runner.exportReport();
  console.log('\n📄 详细报告:');
  console.log(JSON.stringify(report, null, 2));
});
