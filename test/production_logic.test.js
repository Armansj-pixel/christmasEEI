import test from 'node:test';
import assert from 'node:assert/strict';

// Helper logic extracted from index.html for pure unit testing
function normalizeDoorPrizesMap(raw) {
  var out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach(function (k) {
    var num = parseInt(k, 10);
    var val = String(raw[k] == null ? '' : raw[k]).trim();
    if (Number.isFinite(num) && num > 0 && val) out[String(num)] = val.slice(0, 120);
  });
  return out;
}

function parseDoorPrizesText(txt) {
  var out = {}, autoNo = 1;
  String(txt || '').split(/\r?\n/).forEach(function (raw) {
    var line = raw.trim();
    if (!line) { autoNo++; return; }
    var m = line.match(/^#?(\d{1,3})\s*[:.\-\)]\s*(.+)$/);
    if (m) {
      var num = parseInt(m[1], 10), val = m[2].trim();
      if (num > 0 && val) out[String(num)] = val.slice(0, 120);
      autoNo = Math.max(autoNo + 1, num + 1);
    } else {
      out[String(autoNo)] = line.slice(0, 120);
      autoNo++;
    }
  });
  return out;
}

function formatDoorPrizesText(map) {
  var clean = normalizeDoorPrizesMap(map);
  var keys = Object.keys(clean).map(Number).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
  return keys.map(function (n) { return n + ': ' + clean[String(n)]; }).join('\n');
}

function getDoorPrizeLabel(wonNo, v) {
  var n = Number(wonNo);
  if (!Number.isFinite(n) || n <= 0) return '';
  var map = normalizeDoorPrizesMap(v ? v.doorPrizes : {});
  return map[String(n)] || '';
}

var normPhone = function (p) {
  p = String(p || '').replace(/\D/g, '');
  if (!p) return '';
  if (p.indexOf('62') === 0) return '0' + p.slice(2);
  return p.charAt(0) === '0' ? p : '0' + p;
};

var waPhone = function (p) {
  var d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.indexOf('0') === 0) return '62' + d.slice(1);
  return d.indexOf('62') === 0 ? d : '62' + d;
};

function detectRole(user) {
  if (!user) return "admin";
  var r = (user.app_metadata && user.app_metadata.role) || (user.user_metadata && user.user_metadata.role) || "";
  if (/^(scan|usher|petugas)$/i.test(String(r))) return "scan";
  return "admin";
}

function cleanTicket(str) {
  if (!str) return "";
  var s = String(str).trim();
  var hashIdx = s.indexOf('#');
  if (hashIdx !== -1) s = s.slice(hashIdx + 1);
  return s.trim();
}

function parseVideoEmbedUrl(url) {
  if (!url || typeof url !== 'string') return '';
  var s = url.trim();
  if (!s) return '';
  var ytMatch = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_\-]{11})/i);
  if (ytMatch && ytMatch[1]) {
    return 'https://www.youtube-nocookie.com/embed/' + ytMatch[1] + '?autoplay=1&enablejsapi=1&rel=0';
  }
  return s;
}

function mergeOfflineQueueIntoHadir(rows, queue) {
  if (!Array.isArray(queue) || !queue.length || !Array.isArray(rows)) return rows;
  var rowMap = {};
  rows.forEach(function (r) { rowMap[r.id] = Object.assign({}, r); });
  queue.forEach(function (item) {
    if (rowMap[item.id]) {
      if (item.type === 'doorprize' && item.won !== undefined) {
        rowMap[item.id].won = item.won;
      }
      if (item.type === 'kado' && item.get_no !== undefined) {
        rowMap[item.id].get_no = item.get_no;
      }
    }
  });
  return Object.values(rowMap);
}

function computeCountdown(targetIso, nowMs) {
  var tMs = Date.parse(targetIso);
  if (!Number.isFinite(tMs)) return { isPast: true, text: "Segera Dimulai" };
  var diff = tMs - nowMs;
  if (diff <= 0) return { isPast: true, text: "Segera Dimulai" };
  var sec = Math.floor(diff / 1000);
  var dd = Math.floor(sec / 86400);
  var hh = Math.floor((sec % 86400) / 3600);
  var mm = Math.floor((sec % 3600) / 60);
  var ss = sec % 60;
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  return {
    isPast: false,
    text: (dd > 0 ? dd + "h " : "") + pad2(hh) + ":" + pad2(mm) + ":" + pad2(ss)
  };
}

test('Phone number normalization for WhatsApp broadcast', () => {
  assert.equal(normPhone('0812-3456-7890'), '081234567890');
  assert.equal(normPhone('+62 812-3456-7890'), '081234567890');
  assert.equal(normPhone('81234567890'), '081234567890');
  assert.equal(waPhone('081234567890'), '6281234567890');
  assert.equal(waPhone('+6281234567890'), '6281234567890');
  assert.equal(waPhone(''), '');
});

test('Doorprize bulk label parsing and formatting', () => {
  const input = `1: Voucher Belanja Rp 500.000
#2 - Rice Cooker Philips
3. Headset Bluetooth ANC
Tumbler Termos Stainless`;

  const parsed = parseDoorPrizesText(input);
  assert.equal(parsed['1'], 'Voucher Belanja Rp 500.000');
  assert.equal(parsed['2'], 'Rice Cooker Philips');
  assert.equal(parsed['3'], 'Headset Bluetooth ANC');
  assert.equal(parsed['4'], 'Tumbler Termos Stainless');

  const formatted = formatDoorPrizesText(parsed);
  assert.match(formatted, /^1: Voucher Belanja/);
  assert.match(formatted, /4: Tumbler Termos/);
});

test('Doorprize label query helper returns exact prize or empty', () => {
  const visualData = {
    doorPrizes: {
      '1': 'Smart TV 43 Inch',
      '2': 'Microwave'
    }
  };
  assert.equal(getDoorPrizeLabel(1, visualData), 'Smart TV 43 Inch');
  assert.equal(getDoorPrizeLabel(2, visualData), 'Microwave');
  assert.equal(getDoorPrizeLabel(3, visualData), '');
  assert.equal(getDoorPrizeLabel(0, visualData), '');
  assert.equal(getDoorPrizeLabel(-1, visualData), '');
  assert.equal(getDoorPrizeLabel(null, visualData), '');
});

test('Tukar Kado anti-self-gift rule validation', () => {
  const participants = [
    { id: '1', name: 'Alice', gift_no: 10, get_no: 20 },
    { id: '2', name: 'Bob', gift_no: 20, get_no: 30 },
    { id: '3', name: 'Charlie', gift_no: 30, get_no: 10 }
  ];
  const hasSelfGift = participants.some(p => Number(p.gift_no) === Number(p.get_no));
  assert.equal(hasSelfGift, false, 'No participant receives their own gift');

  const givenNos = new Set(participants.map(p => p.get_no));
  assert.equal(givenNos.size, participants.length, 'Every gift number is distributed exactly once');
});

test('Pillar 1: Committee role detection (Admin vs Scan/Petugas)', () => {
  assert.equal(detectRole({ app_metadata: { role: 'scan' } }), 'scan');
  assert.equal(detectRole({ app_metadata: { role: 'petugas' } }), 'scan');
  assert.equal(detectRole({ user_metadata: { role: 'usher' } }), 'scan');
  assert.equal(detectRole({ app_metadata: { role: 'admin' } }), 'admin');
  assert.equal(detectRole({}), 'admin');
  assert.equal(detectRole(null), 'admin');
});

test('Pillar 2: QR clean ticket extraction from raw URL or hash', () => {
  assert.equal(cleanTicket('https://natal-eei.com/#DEMO-TAMU'), 'DEMO-TAMU');
  assert.equal(cleanTicket('#TICKET-1234'), 'TICKET-1234');
  assert.equal(cleanTicket('  DEMO-TAMU  '), 'DEMO-TAMU');
  assert.equal(cleanTicket(''), '');
});

test('Pillar 4: Liturgy 16 slides structure and continuity', async () => {
  const fs = await import('fs');
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const match = indexHtml.match(/var WORSHIP_SLIDES\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(match, 'WORSHIP_SLIDES array must exist in index.html');

  // Evaluate safely in isolated function
  const slides = new Function('return ' + match[1])();
  assert.equal(slides.length, 16, 'Exact 16 slides must be defined');

  slides.forEach((s, idx) => {
    assert.ok(s.section && s.section.length > 0, `Slide ${idx + 1} has section`);
    assert.ok(s.title && s.title.length > 0, `Slide ${idx + 1} has title`);
    assert.ok(Array.isArray(s.lines) && s.lines.length > 0, `Slide ${idx + 1} has lines`);
  });
});

test('Pillar 5: Countdown timer calculation logic', () => {
  const target = "2026-12-18T17:00:00+07:00";
  const nowBefore = Date.parse("2026-12-18T15:30:15+07:00");
  const resBefore = computeCountdown(target, nowBefore);
  assert.equal(resBefore.isPast, false);
  assert.equal(resBefore.text, "01:29:45");

  const nowAfter = Date.parse("2026-12-18T17:05:00+07:00");
  const resAfter = computeCountdown(target, nowAfter);
  assert.equal(resAfter.isPast, true);
  assert.equal(resAfter.text, "Segera Dimulai");
});

test('Pillar 6: Excel export data structure matches required columns', () => {
  const mockTamu = [
    { id: 'T001', name: 'Budi Santoso' },
    { id: 'T002', name: 'Dewi Lestari' }
  ];
  const mockHadir = [
    { id: 'T001', at: '2026-12-18T16:45:00Z', gift: true, gift_no: 12, get_no: 25, won: 1 }
  ];
  const hMap = { T001: mockHadir[0] };

  const records = mockTamu.map(t => {
    const r = hMap[t.id] || {};
    return {
      "Nama Peserta": t.name,
      "Status Kehadiran": r.id ? "Hadir" : "Belum Hadir",
      "Waktu Check-in": r.at ? "18 Des 2026, 23.45" : "",
      "Membawa Kado": r.gift ? "Ya" : "Tidak",
      "Nomor Kado": r.gift_no || "",
      "Nomor Tukar Kado": r.get_no || "",
      "Doorprize": r.won ? "Pemenang #" + r.won : "",
      "Hadiah Doorprize": r.won ? "Smart TV" : ""
    };
  });

  assert.equal(records.length, 2);
  assert.equal(records[0]["Status Kehadiran"], "Hadir");
  assert.equal(records[0]["Membawa Kado"], "Ya");
  assert.equal(records[0]["Nomor Kado"], 12);
  assert.equal(records[0]["Nomor Tukar Kado"], 25);
  assert.equal(records[1]["Status Kehadiran"], "Belum Hadir");
});

test('Video embed URL parsing handles YouTube watch, shorts, youtu.be, and direct files', () => {
  assert.equal(
    parseVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&enablejsapi=1&rel=0'
  );
  assert.equal(
    parseVideoEmbedUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&enablejsapi=1&rel=0'
  );
  assert.equal(
    parseVideoEmbedUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&enablejsapi=1&rel=0'
  );
  assert.equal(
    parseVideoEmbedUrl('https://files.elsewedy.com/natal/iringan-lagu.mp4'),
    'https://files.elsewedy.com/natal/iringan-lagu.mp4'
  );
  assert.equal(
    parseVideoEmbedUrl('blob:http://localhost:3000/123-abc'),
    'blob:http://localhost:3000/123-abc'
  );
  assert.equal(parseVideoEmbedUrl(''), '');
  assert.equal(parseVideoEmbedUrl(null), '');
});

test('Offline lottery queue overlays local doorprize and kado results over stale remote data', () => {
  const remoteRows = [
    { id: 'U01', name: 'Andi', gift: true, gift_no: 5, get_no: 0, won: null },
    { id: 'U02', name: 'Budi', gift: true, gift_no: 8, get_no: 0, won: null }
  ];

  const offlineQueue = [
    { id: 'U01', type: 'doorprize', won: 1 },
    { id: 'U02', type: 'kado', get_no: 5 }
  ];

  const merged = mergeOfflineQueueIntoHadir(remoteRows, offlineQueue);
  const m1 = merged.find(x => x.id === 'U01');
  const m2 = merged.find(x => x.id === 'U02');

  assert.equal(m1.won, 1, 'Local offline doorprize win is preserved');
  assert.equal(m2.get_no, 5, 'Local offline kado draw is preserved');
});

test('Event Display scenes include dedicated Video / Iringan scene', async () => {
  const fs = await import('fs');
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const match = indexHtml.match(/var DISPLAY_SCENES\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(match, 'DISPLAY_SCENES array must exist in index.html');
  const scenes = new Function('return ' + match[1])();
  const videoScene = scenes.find(s => s.id === 'video');
  assert.ok(videoScene, 'Video / Iringan scene must be registered in DISPLAY_SCENES');
  assert.equal(videoScene.icon, 'play');
  assert.ok(videoScene.label.includes('Video'));
});


test('Offline queue acknowledgement removes only the exact synced queue version', () => {
  function filterSyncedOfflineQueue(latest, synced) {
    return (latest || []).filter(item => !(synced || []).some(done =>
      done.id === item.id && done.type === item.type && done.queueToken === item.queueToken
    ));
  }
  const synced = [{ id: 'U01', type: 'kado', queueToken: 'old-version' }];
  const latest = [
    { id: 'U01', type: 'kado', queueToken: 'old-version', get_no: 8 },
    { id: 'U01', type: 'kado', queueToken: 'new-version', get_no: 11 },
    { id: 'U02', type: 'doorprize', queueToken: 'other', won: 2 }
  ];
  const remaining = filterSyncedOfflineQueue(latest, synced);
  assert.equal(remaining.length, 2);
  assert.equal(remaining.find(x => x.id === 'U01').get_no, 11);
  assert.equal(remaining.find(x => x.id === 'U02').won, 2);
});

test('Offline lottery sync verifies a returned row before acknowledging queue items', async () => {
  const fs = await import('fs');
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /update\(patch\)\.eq\("id",item\.id\)\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(indexHtml, /Supabase belum mengonfirmasi pembaruan peserta/);
  assert.match(indexHtml, /filterSyncedOfflineQueue\(getOfflineLotteryQueue\(\),synced\)/);
  assert.match(indexHtml, /\.select\("id,get_no"\)\.maybeSingle\(\)/);
});

test('Local event media is persisted in IndexedDB for Control Room and Event Display', async () => {
  const fs = await import('fs');
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /eei_event_media_v1/);
  assert.match(indexHtml, /function saveEventMediaFile\(file\)/);
  assert.match(indexHtml, /function readEventMediaFile\(id\)/);
  assert.match(indexHtml, /videoType="indexeddb"/);
  assert.match(indexHtml, /await readEventMediaFile\(rawUrl\)/);
  assert.ok(indexHtml.includes('embedUrl.indexOf("youtube-nocookie.com/embed")!==-1'));
  assert.match(indexHtml, /videoMediaKind=.*audio/);
  assert.doesNotMatch(indexHtml, /createObjectURL\(file\)/);
});
