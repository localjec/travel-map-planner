/**
 * 旅行路径规划器 - 主逻辑
 * 依赖：百度地图 JS API v3.0
 */

// ===================== 全局状态 =====================
const State = {
  map: null,
  places: [],          // { id, name, addr, lng, lat, stay:0, depart:null, leave:null, lockDepart:false, lockLeave:false, anchored:false, marker:null }
  routes: {},          // key: "fromId-toId", value: { transport, duration, distance, steps, routeIndex }
  selectedTransport: 'walking',
  dragSrcIndex: null,
  editingPlaceId: null,
  lockDepartState: false,
  lockLeaveState: false,
  mapClickEnabled: true,
  polylines: [],
  routeModalData: null,  // { fromIdx, toIdx, selectedRouteIndex, results }
  geocoder: null,
  localSearch: null,
  walkingRoute: null,
  transitRoute: null,
  drivingRoute: null,
};

// ===================== 工具函数 =====================
let toastTimer = null;
function showToast(msg, type = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (type ? ' ' + type : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3000);
}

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

function transportIcon(t) {
  const icons = {
    walking: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="2"/><path d="M12 7l-2 5h4l-2 5"/><path d="M10 12l-3 5"/><path d="M14 12l3 5"/></svg>`,
    transit: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="14" rx="2"/><path d="M3 9h18"/><path d="M8 17l-2 4"/><path d="M16 17l2 4"/></svg>`,
    driving: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17H3a2 2 0 01-2-2V9a2 2 0 012-2h14l4 4v4a2 2 0 01-2 2h-2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>`,
  };
  return icons[t] || '';
}

function transportName(t) {
  return { walking: '步行', transit: '公共交通', driving: '驾车' }[t] || t;
}

// ===================== 自动滚动（全局初始化一次，避免堆积）=====================
let _autoScrollInterval = null;
function initAutoScroll() {
  const sidebar = document.getElementById('sidebar');
  sidebar.addEventListener('dragover', e => {
    const rect = sidebar.getBoundingClientRect();
    const y = e.clientY - rect.top;
    clearInterval(_autoScrollInterval);
    if (y < 60) {
      _autoScrollInterval = setInterval(() => { sidebar.scrollTop -= 8; }, 30);
    } else if (y > rect.height - 60) {
      _autoScrollInterval = setInterval(() => { sidebar.scrollTop += 8; }, 30);
    }
  });
  sidebar.addEventListener('dragleave', () => clearInterval(_autoScrollInterval));
  sidebar.addEventListener('drop', () => clearInterval(_autoScrollInterval));
}
// 页面加载后立即初始化一次
document.addEventListener('DOMContentLoaded', initAutoScroll);

// ===================== 地图初始化 =====================
window.onBMapLoad = function () {
  State.map = new BMap.Map('map', { enableMapClick: false });
  State.map.centerAndZoom(new BMap.Point(116.404, 39.915), 12);
  State.map.enableScrollWheelZoom(true);
  State.map.addControl(new BMap.NavigationControl());
  State.map.addControl(new BMap.ScaleControl());

  State.geocoder = new BMap.Geocoder();

  // 地图点击添加地点
  State.map.addEventListener('click', function (e) {
    if (!State.mapClickEnabled) return;
    const pt = e.point;
    State.geocoder.getLocation(pt, function (result) {
      if (result) {
        const name = result.surroundingPois && result.surroundingPois.length > 0
          ? result.surroundingPois[0].title
          : result.address || `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}`;
        addPlace({ name, addr: result.address || '', lng: pt.lng, lat: pt.lat });
      } else {
        addPlace({ name: `位置 (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`, addr: '', lng: pt.lng, lat: pt.lat });
      }
    });
  });

  // 路线规划服务：每次规划时按需新建实例（百度地图 API v3.0 要求在构造时传入 onSearchComplete）
  // State.walkingRoute / transitRoute / drivingRoute 不再预先创建
};

// ===================== 地点管理 =====================
function addPlace(info) {
  const place = {
    id: genId(),
    name: info.name,
    addr: info.addr || '',
    lng: info.lng,
    lat: info.lat,
    stay: 0,
    depart: null,
    leave: null,
    lockDepart: false,
    lockLeave: false,
    anchored: false,
    marker: null,
  };
  State.places.push(place);
  addMarker(place);
  renderPlaceList();
  showToast(`已添加：${place.name}`, 'success');
}

function addMarker(place) {
  const pt = new BMap.Point(place.lng, place.lat);
  const idx = State.places.findIndex(p => p.id === place.id);
  const label = String(idx + 1);

  // 自定义图标
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 40;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(16, 16, 14, 0, Math.PI * 2);
  ctx.fillStyle = place.anchored ? '#E76F51' : '#F4A261';
  ctx.fill();
  ctx.fillStyle = '#000';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 16, 16);
  ctx.beginPath();
  ctx.moveTo(16, 30);
  ctx.lineTo(10, 22);
  ctx.lineTo(22, 22);
  ctx.closePath();
  ctx.fillStyle = place.anchored ? '#E76F51' : '#F4A261';
  ctx.fill();

  const icon = new BMap.Icon(canvas.toDataURL(), new BMap.Size(32, 40), {
    anchor: new BMap.Size(16, 40)
  });
  const marker = new BMap.Marker(pt, { icon });
  marker.addEventListener('click', function () {
    openPlaceEdit(place.id);
  });

  // 标注名称
  const labelEl = new BMap.Label(place.name, {
    offset: new BMap.Size(18, -8)
  });
  labelEl.setStyle({
    background: 'rgba(15,17,23,0.85)',
    border: '1px solid #2e3250',
    color: '#e8eaf0',
    fontSize: '12px',
    padding: '3px 7px',
    borderRadius: '4px',
    fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
    whiteSpace: 'nowrap',
  });
  marker.setLabel(labelEl);

  State.map.addOverlay(marker);
  place.marker = marker;
}

function removeMarker(place) {
  if (place.marker) {
    State.map.removeOverlay(place.marker);
    place.marker = null;
  }
}

function refreshAllMarkers() {
  State.places.forEach(p => removeMarker(p));
  State.places.forEach(p => addMarker(p));
}

function removePlace(id) {
  const idx = State.places.findIndex(p => p.id === id);
  if (idx === -1) return;
  removeMarker(State.places[idx]);
  // 清除相关路线缓存
  const keys = Object.keys(State.routes);
  keys.forEach(k => {
    if (k.includes(id)) delete State.routes[k];
  });
  State.places.splice(idx, 1);
  refreshAllMarkers();
  renderPlaceList();
  drawAllPolylines();
}

function toggleAnchor(id) {
  const p = State.places.find(p => p.id === id);
  if (!p) return;
  p.anchored = !p.anchored;
  removeMarker(p);
  addMarker(p);
  renderPlaceList();
}

// ===================== 渲染地点列表 =====================
function renderPlaceList() {
  const list = document.getElementById('place-list');
  const empty = document.getElementById('place-empty');
  const count = document.getElementById('place-count');
  count.textContent = State.places.length;

  if (State.places.length === 0) {
    list.innerHTML = '';
    list.appendChild(empty);
    return;
  }

  list.innerHTML = '';

  State.places.forEach((place, idx) => {
    // 在相邻地点之间插入交通信息行
    if (idx > 0) {
      const prevPlace = State.places[idx - 1];
      const routeKey = `${prevPlace.id}-${place.id}`;
      const route = State.routes[routeKey];
      const transitEl = document.createElement('li');
      transitEl.className = 'transit-item';
      transitEl.dataset.fromIdx = idx - 1;
      transitEl.dataset.toIdx = idx;
      if (route) {
        transitEl.innerHTML = `
          <div class="transit-badge">
            ${transportIcon(route.transport)}
            ${formatDuration(route.duration)} · ${formatDistance(route.distance)}
          </div>
          <span style="font-size:10px;color:var(--text-muted)">${transportName(route.transport)}</span>
        `;
      } else {
        transitEl.innerHTML = `
          <div class="transit-badge" style="color:var(--text-muted);border-style:dashed">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            点击规划路线
          </div>
        `;
      }
      transitEl.addEventListener('click', () => openRouteModal(idx - 1, idx));
      list.appendChild(transitEl);
    }

    // 地点卡片
    const li = document.createElement('li');
    li.className = 'place-item' + (place.anchored ? ' anchored' : '');
    li.dataset.id = place.id;
    li.dataset.idx = idx;
    li.draggable = true;

    // 构建 meta tags
    let metaHtml = '';
    if (place.stay > 0) {
      metaHtml += `<span class="meta-tag"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>${place.stay}分钟</span>`;
    }
    if (place.depart) {
      metaHtml += `<span class="meta-tag${place.lockDepart ? ' locked' : ''}">
        ${place.lockDepart ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0"/></svg>' : ''}
        出发 ${formatDatetime(place.depart)}
      </span>`;
    }
    if (place.leave) {
      metaHtml += `<span class="meta-tag${place.lockLeave ? ' locked' : ''}">
        ${place.lockLeave ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0"/></svg>' : ''}
        离开 ${formatDatetime(place.leave)}
      </span>`;
    }

    li.innerHTML = `
      <div class="place-header">
        <span class="place-drag-handle" title="拖拽排序">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="18" x2="16" y2="18"/></svg>
        </span>
        <span class="place-index">${idx + 1}</span>
        <span class="place-name" title="${place.name}">${place.name}</span>
        <div class="place-actions">
          <button class="btn-place-action${place.anchored ? ' active' : ''}" data-action="anchor" title="${place.anchored ? '取消锁定' : '锁定位置'}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          </button>
          <button class="btn-place-action" data-action="edit" title="编辑时间">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </button>
          <button class="btn-place-action" data-action="locate" title="定位到地图">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          </button>
          <button class="btn-place-action danger" data-action="remove" title="删除">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
      ${metaHtml ? `<div class="place-meta">${metaHtml}</div>` : ''}
    `;

    // 按钮事件
    li.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const action = btn.dataset.action;
        if (action === 'remove') removePlace(place.id);
        else if (action === 'anchor') toggleAnchor(place.id);
        else if (action === 'edit') openPlaceEdit(place.id);
        else if (action === 'locate') {
          State.map.panTo(new BMap.Point(place.lng, place.lat));
          State.map.setZoom(15);
        }
      });
    });

    // 拖拽事件
    li.addEventListener('dragstart', e => {
      State.dragSrcIndex = idx;
      li.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    li.addEventListener('dragend', () => {
      li.classList.remove('dragging');
      document.querySelectorAll('.place-item').forEach(el => el.classList.remove('drag-over'));
    });
    li.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      document.querySelectorAll('.place-item').forEach(el => el.classList.remove('drag-over'));
      li.classList.add('drag-over');
    });
    li.addEventListener('drop', e => {
      e.preventDefault();
      const toIdx = parseInt(li.dataset.idx);
      if (State.dragSrcIndex !== null && State.dragSrcIndex !== toIdx) {
        const moved = State.places.splice(State.dragSrcIndex, 1)[0];
        State.places.splice(toIdx, 0, moved);
        State.routes = {}; // 顺序变了，清除路线缓存
        refreshAllMarkers();
        renderPlaceList();
        drawAllPolylines();
      }
      State.dragSrcIndex = null;
    });

    // 为 transit-item 也绑定 dragover/drop，使拖拽经过时可以正常 drop（Bug #2 修复）
    if (idx > 0) {
      const transitItems = list.querySelectorAll('.transit-item');
      transitItems.forEach(ti => {
        ti.addEventListener('dragover', e => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          // 高亮下方的 place-item
          document.querySelectorAll('.place-item').forEach(el => el.classList.remove('drag-over'));
          const nextLi = ti.nextElementSibling;
          if (nextLi && nextLi.classList.contains('place-item')) {
            nextLi.classList.add('drag-over');
          }
        });
        ti.addEventListener('drop', e => {
          e.preventDefault();
          // drop 到 transit-item 上，等同于 drop 到其下方的 place-item
          const nextLi = ti.nextElementSibling;
          if (nextLi && nextLi.classList.contains('place-item')) {
            const toIdx = parseInt(nextLi.dataset.idx);
            if (State.dragSrcIndex !== null && State.dragSrcIndex !== toIdx) {
              const moved = State.places.splice(State.dragSrcIndex, 1)[0];
              State.places.splice(toIdx, 0, moved);
              State.routes = {};
              refreshAllMarkers();
              renderPlaceList();
              drawAllPolylines();
            }
            State.dragSrcIndex = null;
          }
        });
      });
    }

    list.appendChild(li);
  });
}

// ===================== 搜索功能 =====================
document.getElementById('btn-search').addEventListener('click', doSearch);
document.getElementById('input-search').addEventListener('keydown', e => {
  if (e.key === 'Enter') doSearch();
});

function doSearch() {
  const keyword = document.getElementById('input-search').value.trim();
  const city = document.getElementById('input-city').value.trim();
  if (!keyword) { showToast('请输入搜索关键词', 'error'); return; }
  if (!State.map) { showToast('地图尚未加载', 'error'); return; }

  const resultList = document.getElementById('search-results');
  resultList.innerHTML = '<li style="padding:8px;color:var(--text-muted);font-size:12px">搜索中...</li>';

  const options = { onSearchComplete: handleSearchResult };
  if (city) options.location = city;

  const local = new BMap.LocalSearch(State.map, options);
  if (city) local.setLocation(city);
  local.search(keyword);

  function handleSearchResult(results) {
    resultList.innerHTML = '';
    if (!results || local.getStatus() !== BMAP_STATUS_SUCCESS) {
      resultList.innerHTML = '<li style="padding:8px;color:var(--text-muted);font-size:12px">未找到结果</li>';
      return;
    }
    const count = results.getCurrentNumPois();
    if (count === 0) {
      resultList.innerHTML = '<li style="padding:8px;color:var(--text-muted);font-size:12px">未找到结果</li>';
      return;
    }
    for (let i = 0; i < count; i++) {
      const poi = results.getPoi(i);
      if (!poi) continue;
      const li = document.createElement('li');
      li.className = 'search-result-item';
      li.innerHTML = `
        <div class="result-info">
          <div class="result-name">${poi.title}</div>
          <div class="result-addr">${poi.address || ''}</div>
        </div>
        <button class="btn-add-result" title="添加到列表">+</button>
      `;
      li.querySelector('.btn-add-result').addEventListener('click', e => {
        e.stopPropagation();
        addPlace({ name: poi.title, addr: poi.address || '', lng: poi.point.lng, lat: poi.point.lat });
        State.map.panTo(poi.point);
      });
      li.addEventListener('click', () => {
        State.map.panTo(poi.point);
        State.map.setZoom(16);
      });
      resultList.appendChild(li);
    }
  }
}

// ===================== 地点编辑弹窗 =====================
function openPlaceEdit(id) {
  const place = State.places.find(p => p.id === id);
  if (!place) return;
  State.editingPlaceId = id;
  State.lockDepartState = place.lockDepart;
  State.lockLeaveState = place.lockLeave;

  document.getElementById('modal-place-title').textContent = place.name;
  document.getElementById('edit-stay').value = place.stay || '';
  document.getElementById('edit-depart').value = toInputDatetime(place.depart);
  document.getElementById('edit-leave').value = toInputDatetime(place.leave);

  updateLockBtn('lock-depart', State.lockDepartState);
  updateLockBtn('lock-leave', State.lockLeaveState);

  document.getElementById('modal-place').style.display = 'flex';
}

function updateLockBtn(btnId, locked) {
  const btn = document.getElementById(btnId);
  btn.classList.toggle('locked', locked);
  btn.querySelector('.icon-unlock').style.display = locked ? 'none' : '';
  btn.querySelector('.icon-lock').style.display = locked ? '' : 'none';
}

document.getElementById('lock-depart').addEventListener('click', () => {
  State.lockDepartState = !State.lockDepartState;
  updateLockBtn('lock-depart', State.lockDepartState);
});
document.getElementById('lock-leave').addEventListener('click', () => {
  State.lockLeaveState = !State.lockLeaveState;
  updateLockBtn('lock-leave', State.lockLeaveState);
});

document.getElementById('modal-place-close').addEventListener('click', () => {
  document.getElementById('modal-place').style.display = 'none';
});
document.getElementById('btn-place-cancel').addEventListener('click', () => {
  document.getElementById('modal-place').style.display = 'none';
});
document.getElementById('btn-place-confirm').addEventListener('click', () => {
  const place = State.places.find(p => p.id === State.editingPlaceId);
  if (!place) return;
  place.stay = parseInt(document.getElementById('edit-stay').value) || 0;
  const departVal = document.getElementById('edit-depart').value;
  const leaveVal = document.getElementById('edit-leave').value;
  place.depart = departVal ? new Date(departVal).getTime() : null;
  place.leave = leaveVal ? new Date(leaveVal).getTime() : null;
  place.lockDepart = State.lockDepartState;
  place.lockLeave = State.lockLeaveState;
  document.getElementById('modal-place').style.display = 'none';
  renderPlaceList();
  showToast('已保存', 'success');
});

// ===================== 手动路径规划弹窗 =====================
function openRouteModal(fromIdx, toIdx) {
  if (State.places.length < 2) return;
  const from = State.places[fromIdx];
  const to = State.places[toIdx];
  if (!from || !to) return;

  State.routeModalData = { fromIdx, toIdx, selectedRouteIndex: 0, results: null };

  document.getElementById('route-from-to').innerHTML = `
    <span class="place-tag">${from.name}</span>
    <span class="arrow">→</span>
    <span class="place-tag">${to.name}</span>
  `;

  // 重置 tab 状态
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.tab-btn[data-t="walking"]').classList.add('active');

  document.getElementById('modal-route').style.display = 'flex';
  planRoute(fromIdx, toIdx, 'walking');
}

document.getElementById('modal-route-close').addEventListener('click', () => {
  document.getElementById('modal-route').style.display = 'none';
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const t = btn.dataset.t;
    const d = State.routeModalData;
    if (d) planRoute(d.fromIdx, d.toIdx, t);
  });
});

document.getElementById('btn-confirm-route').addEventListener('click', () => {
  const d = State.routeModalData;
  if (!d || !d.results) return;
  const from = State.places[d.fromIdx];
  const to = State.places[d.toIdx];
  const key = `${from.id}-${to.id}`;
  const result = d.results[d.selectedRouteIndex] || d.results[0];
  State.routes[key] = result;
  document.getElementById('modal-route').style.display = 'none';
  renderPlaceList();
  drawAllPolylines();
  showToast('路线已保存', 'success');
});

function planRoute(fromIdx, toIdx, transport) {
  const from = State.places[fromIdx];
  const to = State.places[toIdx];
  const fromPt = new BMap.Point(from.lng, from.lat);
  const toPt = new BMap.Point(to.lng, to.lat);

  document.getElementById('route-info').innerHTML = `
    <div class="route-loading"><div class="spinner"></div><span>正在规划路线...</span></div>
  `;
  document.getElementById('route-options').innerHTML = '';

  console.log('[planRoute] 开始规划', transport, from.name, '->', to.name);
  console.log('[planRoute] fromPt:', fromPt, 'toPt:', toPt);

  // 百度地图 API v3.0 正确用法：每次新建路线对象，在构造时通过 onSearchComplete 传入回调
  if (transport === 'walking') {
    const walker = new BMap.WalkingRoute(State.map, {
      renderOptions: { map: null, autoViewport: false },
      onSearchComplete: function (results) {
        console.log('[walking] onSearchComplete 触发, status:', walker.getStatus());
        if (walker.getStatus() !== BMAP_STATUS_SUCCESS) { showRouteError(); return; }
        const plan = results.getPlan(0);
        if (!plan) { showRouteError(); return; }
        const route = plan.getRoute(0);
        const rawDur = plan.getDuration();
        const rawDist = plan.getDistance();
        console.log('[walking] duration:', rawDur, 'distance:', rawDist);
        const steps = [];
        for (let i = 0; i < route.getNumSteps(); i++) {
          steps.push(route.getStep(i).getDescription(false));
        }
        const res = [{
          transport: 'walking',
          duration: parseDurationText(rawDur),    // 解析为秒数（用于时间计算）
          distance: parseDistanceText(rawDist),   // 解析为米数（用于时间计算）
          durationText: String(rawDur),           // 原始文本（用于显示）
          distanceText: String(rawDist),          // 原始文本（用于显示）
          steps,
          name: '步行路线',
        }];
        State.routeModalData.results = res;
        State.routeModalData.selectedRouteIndex = 0;
        renderRouteOptions(res, transport);
      }
    });
    walker.search(fromPt, toPt);

  } else if (transport === 'driving') {
    const driver = new BMap.DrivingRoute(State.map, {
      renderOptions: { map: null, autoViewport: false },
      onSearchComplete: function (results) {
        if (driver.getStatus() !== BMAP_STATUS_SUCCESS) { showRouteError(); return; }
        const numPlans = results.getNumPlans();
        const res = [];
        for (let pi = 0; pi < Math.min(numPlans, 3); pi++) {
          const plan = results.getPlan(pi);
          const route = plan.getRoute(0);
          const rawDur = plan.getDuration();
          const rawDist = plan.getDistance();
          const steps = [];
          for (let i = 0; i < route.getNumSteps(); i++) {
            steps.push(route.getStep(i).getDescription(false));
          }
          res.push({
            transport: 'driving',
            duration: parseDurationText(rawDur),
            distance: parseDistanceText(rawDist),
            durationText: String(rawDur),
            distanceText: String(rawDist),
            steps,
            name: `驾车方案 ${pi + 1}`,
          });
        }
        if (res.length === 0) { showRouteError(); return; }
        State.routeModalData.results = res;
        State.routeModalData.selectedRouteIndex = 0;
        renderRouteOptions(res, transport);
      }
    });
    driver.search(fromPt, toPt);

  } else if (transport === 'transit') {
    const transiter = new BMap.TransitRoute(State.map, {
      renderOptions: { map: null, autoViewport: false },
      policy: BMAP_TRANSIT_POLICY_LEAST_TIME,
      onSearchComplete: function (results) {
        if (transiter.getStatus() !== BMAP_STATUS_SUCCESS) { showRouteError(); return; }
        const numPlans = results.getNumPlans();
        const res = [];
        for (let pi = 0; pi < Math.min(numPlans, 5); pi++) {
          const plan = results.getPlan(pi);
          const rawDur = plan.getDuration();
          const rawDist = plan.getDistance();
          const lines = [];
          for (let li = 0; li < plan.getNumLines(); li++) {
            lines.push(plan.getLine(li).title);
          }
          res.push({
            transport: 'transit',
            duration: parseDurationText(rawDur),
            distance: parseDistanceText(rawDist),
            durationText: String(rawDur),
            distanceText: String(rawDist),
            steps: lines,
            name: `公交方案 ${pi + 1}`,
          });
        }
        if (res.length === 0) { showRouteError(); return; }
        State.routeModalData.results = res;
        State.routeModalData.selectedRouteIndex = 0;
        renderRouteOptions(res, transport);
      }
    });
    transiter.search(fromPt, toPt);
  }
}

function showRouteError() {
  document.getElementById('route-info').innerHTML = `
    <div style="padding:20px;text-align:center;color:var(--danger);font-size:13px">
      路线规划失败，请检查地点是否在同一城市或网络连接
    </div>
  `;
}

function renderRouteOptions(results, transport) {
  const infoEl = document.getElementById('route-info');
  const optionsEl = document.getElementById('route-options');

  // 显示第一条路线摘要
  const first = results[0];
  infoEl.innerHTML = `
    <div class="route-summary">
      <div class="route-stat">
        <div class="val">${first.durationText || formatDuration(first.duration)}</div>
        <div class="lbl">预计时间</div>
      </div>
      <div class="route-stat">
        <div class="val">${first.distanceText || formatDistance(first.distance)}</div>
        <div class="lbl">距离</div>
      </div>
      <div class="route-stat">
        <div class="val">${transportName(transport)}</div>
        <div class="lbl">交通方式</div>
      </div>
    </div>
  `;

  optionsEl.innerHTML = '';
  results.forEach((r, i) => {
    const div = document.createElement('div');
    div.className = 'route-option' + (i === 0 ? ' selected' : '');
    div.innerHTML = `
      <div class="route-option-header">
        <span class="route-option-name">${r.name}</span>
        <span class="route-option-meta">${r.durationText || formatDuration(r.duration)} · ${r.distanceText || formatDistance(r.distance)}</span>
      </div>
      <div class="route-steps">
        ${r.steps.slice(0, 4).map(s => `<div class="route-step"><span class="route-step-dot"></span><span>${s}</span></div>`).join('')}
        ${r.steps.length > 4 ? `<div style="color:var(--text-muted);font-size:10px;margin-top:2px">...共${r.steps.length}步</div>` : ''}
      </div>
    `;
    div.addEventListener('click', () => {
      document.querySelectorAll('.route-option').forEach(el => el.classList.remove('selected'));
      div.classList.add('selected');
      State.routeModalData.selectedRouteIndex = i;
      // 更新摘要
      infoEl.innerHTML = `
        <div class="route-summary">
          <div class="route-stat">
            <div class="val">${r.durationText || formatDuration(r.duration)}</div>
            <div class="lbl">预计时间</div>
          </div>
          <div class="route-stat">
            <div class="val">${r.distanceText || formatDistance(r.distance)}</div>
            <div class="lbl">距离</div>
          </div>
          <div class="route-stat">
            <div class="val">${transportName(transport)}</div>
            <div class="lbl">交通方式</div>
          </div>
        </div>
      `;
    });
    optionsEl.appendChild(div);
  });
}

// 解析百度地图返回的时间（可能是秒数 number，也可能是 "1小时30分钟" 字符串）为秒数
function parseDurationText(text) {
  if (text === null || text === undefined) return 0;
  // 如果是数字，直接当秒数返回
  if (typeof text === 'number') return Math.round(text);
  // 强制转字符串再解析
  const s = String(text);
  if (!s) return 0;
  let total = 0;
  const h = s.match(/(\d+)\s*小时/);
  const m = s.match(/(\d+)\s*分钟/);
  const sec = s.match(/(\d+)\s*秒/);
  if (h) total += parseInt(h[1]) * 3600;
  if (m) total += parseInt(m[1]) * 60;
  if (sec) total += parseInt(sec[1]);
  // 如果没匹配到任何单位，尝试直接当纯数字秒数
  if (total === 0 && /^\d+$/.test(s.trim())) total = parseInt(s.trim());
  return total;
}

// 解析百度地图返回的距离（可能是米数 number，也可能是 "2.5公里"/"500米" 字符串）为米数
function parseDistanceText(text) {
  if (text === null || text === undefined) return 0;
  // 如果是数字，直接当米数返回
  if (typeof text === 'number') return Math.round(text);
  const s = String(text);
  if (!s) return 0;
  const km = s.match(/([\d.]+)\s*公里/);
  const m  = s.match(/([\d.]+)\s*米/);
  if (km) return Math.round(parseFloat(km[1]) * 1000);
  if (m)  return Math.round(parseFloat(m[1]));
  // 纯数字则直接当米
  if (/^[\d.]+$/.test(s.trim())) return Math.round(parseFloat(s.trim()));
  return 0;
}

// ===================== 一键规划 =====================
document.querySelectorAll('.btn-plan').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    if (State.places.length < 2) { showToast('至少需要2个地点', 'error'); return; }
    autoRoute(mode);
  });
});

function autoRoute(mode) {
  let order = State.places.map((_, i) => i);

  if (mode === 'loop') {
    // 环线：贪心最近邻算法（锚定点保持位置）
    order = greedyTSP(true);
  } else if (mode === 'shortest') {
    // 不绕路：贪心最近邻（不成环）
    order = greedyTSP(false);
  }
  // 按序：保持原顺序

  // 重排（非锚定点）
  if (mode !== 'order') {
    const anchored = State.places.map((p, i) => p.anchored ? i : -1).filter(i => i >= 0);
    if (anchored.length === 0) {
      const reordered = order.map(i => State.places[i]);
      State.places.splice(0, State.places.length, ...reordered);
    } else {
      // 保留锚定点位置，重排其余（Bug #3 修复：按 TSP 排序后的顺序填入非锚定点）
      const freePlaces = order.filter(i => !State.places[i].anchored).map(i => State.places[i]);
      const newPlaces = [...State.places];
      let fi = 0;
      for (let i = 0; i < newPlaces.length; i++) {
        if (!newPlaces[i].anchored) {
          newPlaces[i] = freePlaces[fi++];
        }
      }
      State.places.splice(0, State.places.length, ...newPlaces);
    }
  }

  State.routes = {};
  refreshAllMarkers();
  renderPlaceList();

  // 批量规划路线
  batchPlanRoutes(0, () => {
    drawAllPolylines();
    renderPlaceList();
    showToast('路径规划完成', 'success');
  });
}

function greedyTSP(loop) {
  const n = State.places.length;
  const visited = new Array(n).fill(false);
  const order = [0];
  visited[0] = true;

  for (let step = 1; step < n; step++) {
    const last = order[order.length - 1];
    let best = -1, bestDist = Infinity;
    for (let j = 0; j < n; j++) {
      if (!visited[j]) {
        const d = haversine(State.places[last], State.places[j]);
        if (d < bestDist) { bestDist = d; best = j; }
      }
    }
    if (best >= 0) { order.push(best); visited[best] = true; }
  }
  return order;
}

function haversine(a, b) {
  const R = 6371000;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
}

// 批量规划（串行，避免 API 限流）
function batchPlanRoutes(idx, done) {
  if (idx >= State.places.length - 1) { done(); return; }
  const from = State.places[idx];
  const to = State.places[idx + 1];
  const key = `${from.id}-${to.id}`;
  if (State.routes[key]) { batchPlanRoutes(idx + 1, done); return; }

  const transport = State.selectedTransport;
  const fromPt = new BMap.Point(from.lng, from.lat);
  const toPt = new BMap.Point(to.lng, to.lat);

  const next = (duration, distance, durationText, distanceText) => {
    State.routes[key] = { transport, duration, distance, durationText, distanceText };
    setTimeout(() => batchPlanRoutes(idx + 1, done), 300);
  };

  // 每次新建路线对象，在构造时传入 onSearchComplete 回调（百度地图 API v3.0 正确用法）
  if (transport === 'walking') {
    const walker = new BMap.WalkingRoute(State.map, {
      renderOptions: { map: null, autoViewport: false },
      onSearchComplete: function (results) {
        if (walker.getStatus() !== BMAP_STATUS_SUCCESS) { next(0, 0, '--', '--'); return; }
        const plan = results.getPlan(0);
        if (!plan) { next(0, 0, '--', '--'); return; }
        const rawDur = plan.getDuration();
        const rawDist = plan.getDistance();
        next(parseDurationText(rawDur), parseDistanceText(rawDist), String(rawDur), String(rawDist));
      }
    });
    walker.search(fromPt, toPt);

  } else if (transport === 'driving') {
    const driver = new BMap.DrivingRoute(State.map, {
      renderOptions: { map: null, autoViewport: false },
      onSearchComplete: function (results) {
        if (driver.getStatus() !== BMAP_STATUS_SUCCESS) { next(0, 0, '--', '--'); return; }
        const plan = results.getPlan(0);
        if (!plan) { next(0, 0, '--', '--'); return; }
        const rawDur = plan.getDuration();
        const rawDist = plan.getDistance();
        next(parseDurationText(rawDur), parseDistanceText(rawDist), String(rawDur), String(rawDist));
      }
    });
    driver.search(fromPt, toPt);

  } else {
    const transiter = new BMap.TransitRoute(State.map, {
      renderOptions: { map: null, autoViewport: false },
      policy: BMAP_TRANSIT_POLICY_LEAST_TIME,
      onSearchComplete: function (results) {
        if (transiter.getStatus() !== BMAP_STATUS_SUCCESS) { next(0, 0, '--', '--'); return; }
        const plan = results.getPlan(0);
        if (!plan) { next(0, 0, '--', '--'); return; }
        const rawDur = plan.getDuration();
        const rawDist = plan.getDistance();
        next(parseDurationText(rawDur), parseDistanceText(rawDist), String(rawDur), String(rawDist));
      }
    });
    transiter.search(fromPt, toPt);
  }
}

// ===================== 自动计算时间 =====================
document.getElementById('btn-calc-time').addEventListener('click', calcTimes);

function calcTimes() {
  if (State.places.length === 0) { showToast('请先添加地点', 'error'); return; }

  // 找第一个有出发时间的地点作为起点
  let baseTime = null;
  let baseIdx = -1;
  for (let i = 0; i < State.places.length; i++) {
    if (State.places[i].depart) { baseTime = State.places[i].depart; baseIdx = i; break; }
    if (State.places[i].leave) { baseTime = State.places[i].leave; baseIdx = i; break; }
  }

  if (baseTime === null) {
    // 没有任何时间，从现在开始
    baseTime = Date.now();
    baseIdx = 0;
    if (!State.places[0].lockDepart) State.places[0].depart = baseTime;
  }

  // 向后推算
  let cursor = baseTime;
  for (let i = baseIdx; i < State.places.length; i++) {
    const p = State.places[i];
    // 出发时间
    if (!p.lockDepart) {
      if (i === baseIdx) {
        p.depart = cursor;
      } else {
        // 上一段路线时间
        const prev = State.places[i - 1];
        const routeKey = `${prev.id}-${p.id}`;
        const route = State.routes[routeKey];
        const travelSec = route ? route.duration : 0;
        p.depart = cursor + travelSec * 1000;
      }
    }
    cursor = p.depart || cursor;

    // 离开时间
    if (!p.lockLeave) {
      p.leave = cursor + (p.stay || 0) * 60 * 1000;
    } else if (p.lockLeave && p.leave) {
      // 离开时间被锁定，倒算出发时间
      if (!p.lockDepart) {
        p.depart = p.leave - (p.stay || 0) * 60 * 1000;
      }
    }
    cursor = p.leave || cursor;
  }

  renderPlaceList();
  showToast('时间已自动计算', 'success');
}

// ===================== 交通方式选择 =====================
document.querySelectorAll('.btn-transport').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.btn-transport').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    State.selectedTransport = btn.dataset.transport;
  });
});

// ===================== 地图折线绘制 =====================
function drawAllPolylines() {
  // 清除旧折线
  State.polylines.forEach(pl => State.map.removeOverlay(pl));
  State.polylines = [];

  for (let i = 0; i < State.places.length - 1; i++) {
    const from = State.places[i];
    const to = State.places[i + 1];
    const key = `${from.id}-${to.id}`;
    const route = State.routes[key];

    const fromPt = new BMap.Point(from.lng, from.lat);
    const toPt = new BMap.Point(to.lng, to.lat);

    const polyline = new BMap.Polyline([fromPt, toPt], {
      strokeColor: route ? '#F4A261' : '#555a78',
      strokeWeight: route ? 3 : 2,
      strokeOpacity: route ? 0.85 : 0.4,
      strokeStyle: route ? 'solid' : 'dashed',
    });
    State.map.addOverlay(polyline);
    State.polylines.push(polyline);
  }
}

// ===================== 清空所有 =====================
document.getElementById('btn-clear-all').addEventListener('click', () => {
  if (State.places.length === 0) return;
  if (!confirm('确定要清空所有地点吗？')) return;
  State.places.forEach(p => removeMarker(p));
  State.places = [];
  State.routes = {};
  State.polylines.forEach(pl => State.map.removeOverlay(pl));
  State.polylines = [];
  renderPlaceList();
  showToast('已清空所有地点');
});

// ===================== 关闭弹窗点击遮罩 =====================
document.getElementById('modal-route').addEventListener('click', function (e) {
  if (e.target === this) this.style.display = 'none';
});
document.getElementById('modal-place').addEventListener('click', function (e) {
  if (e.target === this) this.style.display = 'none';
});
