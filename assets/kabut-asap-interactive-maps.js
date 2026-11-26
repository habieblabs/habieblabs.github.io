/* Interactive Stage 9B maps for habieblabs. Static GeoJSON + Leaflet. */
(() => {
  'use strict';

  const DATA_ROOT = '/assets/maps/';
  const boundsFallback = [[-3.55, 110.72], [0.80, 115.86]];
  const number = (value, digits = 2) => {
    if (value === null || value === undefined || value === '') return 'Tidak tersedia';
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString('id-ID', { maximumFractionDigits: digits }) : 'Tidak tersedia';
  };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const popupTable = (rows) => `<div class="stage9b-popup"><table>${rows.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${value}</td></tr>`).join('')}</table></div>`;

  async function loadGeoJSON(name) {
    const response = await fetch(`${DATA_ROOT}${name}.geojson.gz`, { cache: 'force-cache' });
    if (!response.ok) throw new Error(`Data ${name} tidak dapat dimuat (${response.status}).`);
    if (!('DecompressionStream' in window)) {
      throw new Error('Browser ini belum mendukung pembacaan berkas peta terkompresi. Gunakan browser versi terbaru.');
    }
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).json();
  }

  function addBasemap(map) {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
    }).addTo(map);
    L.control.scale({ imperial: false, metric: true, maxWidth: 140 }).addTo(map);
  }

  function showError(element, error) {
    const fallback = element.dataset.mapKind === 'map1' ? '/assets/peta-viirs-aai-area-terbakar.webp' : '/assets/peta-pm25-arah-angin-merra2.webp';
    element.innerHTML = `<div class="interactive-map-error"><strong>Peta belum dapat dimuat.</strong><span>${escapeHtml(error.message || error)}</span><a href="${fallback}" target="_blank" rel="noopener">Buka versi peta statis</a><button type="button" class="map-retry">Coba lagi</button></div>`;
    const retry = element.querySelector('.map-retry');
    if (retry) retry.addEventListener('click', () => {
      element.dataset.mapReady = 'false';
      startMap(element);
    }, { once: true });
  }

  async function startMap1(element) {
    element.innerHTML = '';
    const map = L.map(element, { preferCanvas: true, scrollWheelZoom: false, zoomSnap: 0.25 });
    addBasemap(map);
    const [boundary, positive, negative, burned, points] = await Promise.all([
      loadGeoJSON('kalteng-boundary'),
      loadGeoJSON('map1-aai-positive-cells'),
      loadGeoJSON('map1-aai-negative-cells'),
      loadGeoJSON('map1-union-burned'),
      loadGeoJSON('map1-viirs-points')
    ]);

    const boundaryLayer = L.geoJSON(boundary, {
      interactive: false,
      style: { color: '#273b35', weight: 1.5, opacity: 0.9, fill: false, fillOpacity: 0 }
    }).addTo(map);

    const burnedLayer = L.geoJSON(burned, {
      style: { color: '#9e3b24', weight: 0.6, opacity: 0.85, fillColor: '#e66b43', fillOpacity: 0.68 },
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        layer.bindPopup(popupTable([
          ['Layer', 'Area union-burned'],
          ['Produk sumber', escapeHtml(p.source || 'VNP64A1 atau MCD64A1')],
          ['Periode', escapeHtml(p.event_window || '1–7 September 2026')],
          ['Piksel native', number(p.native_pixels, 0)],
          ['Makna', 'Nilai 1 pada raster union, setidaknya satu produk mendeteksi terbakar']
        ]));
      }
    }).addTo(map);

    const positiveLayer = L.geoJSON(positive, {
      style: { color: '#087f8c', weight: 0.45, opacity: 0.8, fillColor: '#26a6b2', fillOpacity: 0.26 },
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        layer.bindPopup(popupTable([
          ['Sel AAI', escapeHtml(p.cell_id)],
          ['Kelas', 'Positif'],
          ['Rerata AAI', number(p.aai_mean, 4)],
          ['Observasi VIIRS', number(p.viirs_n, 0)],
          ['NOAA-20 / SNPP / NOAA-21', `${number(p.noaa20_n,0)} / ${number(p.snpp_n,0)} / ${number(p.noaa21_n,0)}`],
          ['Confidence tinggi / nominal / rendah', `${number(p.conf_high_n,0)} / ${number(p.conf_nominal_n,0)} / ${number(p.conf_low_n,0)}`],
          ['Estimasi populasi GHSL 2025 dalam sel', number(p.ghsl_pop_est, 0)]
        ]));
      }
    }).addTo(map);

    const negativeLayer = L.geoJSON(negative, {
      style: { color: '#62717a', weight: 0.35, opacity: 0.65, fillColor: '#8a9ba4', fillOpacity: 0.16 },
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        layer.bindPopup(popupTable([
          ['Sel AAI', escapeHtml(p.cell_id)], ['Kelas', 'Negatif'],
          ['Rerata AAI', number(p.aai_mean, 4)], ['Observasi VIIRS', number(p.viirs_n, 0)]
        ]));
      }
    });

    const pointRenderer = L.canvas({ padding: 0.5 });
    const pointsLayer = L.geoJSON(points, {
      renderer: pointRenderer,
      pointToLayer: (feature, latlng) => L.circleMarker(latlng, {
        radius: 2.1, stroke: false, fillColor: '#233f59', fillOpacity: 0.62
      }),
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        const unionText = p.union_burned === 1 ? '1 · piksel union-burned' :
          p.union_burned === 0 ? '0 · tidak terdeteksi terbakar pada common support' :
          'NoData · bukan berarti tidak terbakar';
        layer.bindPopup(popupTable([
          ['Source row ID', number(p.source_row_id, 0)],
          ['Waktu (WIB)', escapeHtml(p.wib)], ['Sensor', escapeHtml(p.sensor)],
          ['Confidence', escapeHtml(p.confidence)], ['FRP', `${number(p.frp_mw, 2)} MW`],
          ['S5P AAI', number(p.aai, 4)], ['Kelas AAI', escapeHtml(p.aai_class)],
          ['Kelas raster union', escapeHtml(unionText)]
        ]));
      }
    });

    L.control.layers(null, {
      'Sel AAI positif (3.734)': positiveLayer,
      'Area union-burned (2.660 piksel native)': burnedLayer,
      'Sel AAI negatif (1.003)': negativeLayer,
      'Observasi VIIRS (29.319)': pointsLayer
    }, { collapsed: false, position: 'topright' }).addTo(map);

    map.fitBounds(boundaryLayer.getBounds(), { padding: [20, 20] });
    element._leafletMap = map;
    element.dataset.mapReady = 'true';
    element.dispatchEvent(new CustomEvent('stage9b:mapready'));
  }

  function pm25Color(value) {
    const stops = [
      [16.4, '#eaf1f3'], [30, '#b9dce0'], [45, '#e7d28a'],
      [60, '#e99a58'], [80, '#d65e50'], [101.72, '#68415f']
    ];
    const v = Number(value);
    if (!Number.isFinite(v)) return '#cbd2d0';
    for (let i = 1; i < stops.length; i++) {
      if (v <= stops[i][0]) {
        const [a, ca] = stops[i - 1], [b, cb] = stops[i];
        const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
        const hex = (h) => [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
        const rgbA=hex(ca), rgbB=hex(cb);
        return '#' + rgbA.map((x,j)=>Math.round(x+(rgbB[j]-x)*t).toString(16).padStart(2,'0')).join('');
      }
    }
    return stops[stops.length - 1][1];
  }

  async function startMap2(element) {
    element.innerHTML = '';
    const map = L.map(element, { preferCanvas: true, scrollWheelZoom: false, zoomSnap: 0.25 });
    addBasemap(map);
    const [boundary, cells, wind] = await Promise.all([
      loadGeoJSON('kalteng-boundary'), loadGeoJSON('map2-pm25-wind-cells'), loadGeoJSON('map2-wind-vectors')
    ]);
    const boundaryLayer = L.geoJSON(boundary, {
      interactive: false,
      style: { color: '#273b35', weight: 1.5, opacity: 0.9, fill: false, fillOpacity: 0 }
    }).addTo(map);

    const pmLayer = L.geoJSON(cells, {
      style: feature => ({
        color: '#ffffff', weight: 0.8, opacity: 0.95,
        fillColor: pm25Color(feature.properties?.pm25_mean7d), fillOpacity: 0.72
      }),
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        layer.bindPopup(popupTable([
          ['Sel grid', escapeHtml(p.cell_id)],
          ['PM2.5 rerata 7 hari', `${number(p.pm25_mean7d, 2)} µg/m³`],
          ['Komponen angin U10M', `${number(p.u10m_ms, 2)} m/s`],
          ['Komponen angin V10M', `${number(p.v10m_ms, 2)} m/s`],
          ['Kecepatan angin', `${number(p.wind_speed_ms, 2)} m/s`],
          ['Bearing TO', `${number(p.bearing_to_deg, 1)}°`],
          ['Resolusi grid target', `${number(p.grid_resolution_deg, 3)}° (~60 km)`]
        ]));
      }
    }).addTo(map);

    const windLayer = L.geoJSON(wind, {
      style: { color: '#263d57', weight: 2.4, opacity: 0.88 },
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        layer.bindPopup(popupTable([
          ['Sel grid', escapeHtml(p.cell_id)],
          ['Kecepatan angin 10 m', `${number(p.wind_speed_ms, 2)} m/s`],
          ['U10M / V10M', `${number(p.u10m_ms,2)} / ${number(p.v10m_ms,2)} m/s`],
          ['Bearing TO', `${number(p.bearing_to_deg, 1)}°`],
          ['Keterangan', 'Arah vektor rerata 7 hari; panjang panah skematis, bukan skala kecepatan atau lintasan asap']
        ]));
      }
    }).addTo(map);

    L.control.layers(null, {
      'PM2.5 rerata 7 hari': pmLayer,
      'Vektor angin 10 m': windLayer
    }, { collapsed: false, position: 'topright' }).addTo(map);
    map.fitBounds(boundaryLayer.getBounds(), { padding: [20, 20] });
    element._leafletMap = map;
    element.dataset.mapReady = 'true';
    element.dispatchEvent(new CustomEvent('stage9b:mapready'));
  }

  function startMap(element) {
    if (element.dataset.mapReady === 'loading' || element.dataset.mapReady === 'true') return;
    element.dataset.mapReady = 'loading';
    element.innerHTML = '<div class="interactive-map-loading">Memuat data spasial Stage 9B…</div>';
    const kind = element.dataset.mapKind;
    const runner = kind === 'map1' ? startMap1 : startMap2;
    runner(element).catch(error => showError(element, error));
  }

  function init() {
    const maps = [...document.querySelectorAll('.interactive-map[data-map-kind]')];
    if (!maps.length) return;
    if (!window.L) {
      maps.forEach(el => showError(el, new Error('Pustaka Leaflet belum tersedia. Periksa koneksi internet lalu muat ulang halaman.')));
      return;
    }
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            startMap(entry.target);
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '300px 0px' });
      maps.forEach(el => observer.observe(el));
    } else {
      maps.forEach(startMap);
    }

    document.querySelectorAll('[data-map-fullscreen]').forEach(button => {
      button.addEventListener('click', async () => {
        const target = document.getElementById(button.dataset.mapFullscreen);
        if (!target) return;
        const shell = target.closest('.interactive-map-shell');
        try {
          if (document.fullscreenElement === shell) await document.exitFullscreen();
          else if (shell?.requestFullscreen) await shell.requestFullscreen();
          else shell?.classList.toggle('map-expanded');
        } catch (_) {
          shell?.classList.toggle('map-expanded');
        }
        setTimeout(() => target._leafletMap?.invalidateSize(), 120);
      });
    });
    document.addEventListener('fullscreenchange', () => {
      document.querySelectorAll('.interactive-map').forEach(el => el._leafletMap?.invalidateSize());
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();