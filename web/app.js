(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- medición (GA4 / Tag Manager cuando se instale) ----------
  window.dataLayer = window.dataLayer || [];
  const track = (event, params) => window.dataLayer.push({ event, ...params });
  const ZONA = { inicio: 'hero', reservar: 'reservar', pistas: 'pistas', clases: 'clases', ligas: 'ligas', precios: 'precios', horario: 'horario', preguntas: 'faq' };
  const zona = (el) => {
    if (el.closest('[data-mbar]')) return 'barra_movil';
    if (el.closest('header')) return 'cabecera';
    if (el.closest('footer')) return 'final';
    const sec = el.closest('section');
    return (sec && ZONA[sec.id]) || 'pagina';
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-evt]');
    if (!a) return;
    track(a.dataset.evt, { cta_location: zona(a), cta_type: a.dataset.ctaType || (a.dataset.evt === 'click_phone' ? 'llamada' : 'reserva'), cta_text: a.textContent.trim() });
  });
  $$('.faq details').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) track('faq_open', { question: d.querySelector('summary').textContent.trim() });
  }));

  // ---------- hora y fecha de Madrid ----------
  const madrid = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
    return { day, min: Number(p.hour) * 60 + Number(p.minute), iso: `${p.year}-${p.month}-${p.day}` };
  };
  const finde = (d) => d === 0 || d === 6;
  // [PENDIENTE: festivos y cierres del club, en formato 'AAAA-MM-DD']
  const FESTIVOS = [];

  // ---------- estado abierto / cerrado (en clave de reserva, nunca «cerrado» como primer mensaje) ----------
  const statuses = $$('[data-status]');
  const DEJA = ' Puedes dejarnos ya tu mensaje.';
  const estado = () => {
    const { day, min, iso } = madrid();
    const h = (hh, mm = 0) => hh * 60 + mm;
    let open = false, t;
    if (FESTIVOS.includes(iso)) t = 'Hoy cerramos por festivo.' + DEJA;
    else if (min < h(10)) t = 'Hoy abrimos a las 10:00.' + DEJA;
    else if (min < h(13, 30)) { open = true; t = finde(day) ? 'Abierto ahora, hasta las 13:30.' : 'Abierto ahora, hasta las 13:30. Por la tarde, desde las 16:00.'; }
    else if (finde(day)) t = (day === 6 ? 'Mañana abrimos a las 10:00.' : 'El lunes abrimos a las 10:00.') + DEJA;
    else if (min < h(16)) t = 'Hoy abrimos a las 16:00.' + DEJA;
    else if (min < h(22, 30)) { open = true; t = 'Abierto ahora, hasta las 22:30.'; }
    else t = 'Mañana abrimos a las 10:00.' + DEJA;
    statuses.forEach((st) => { $('[data-status-text]', st).textContent = t; st.classList.toggle('is-open', open); });
    $$('[data-week] [data-days]').forEach((li) => {
      const hoy = li.dataset.days.split(' ').includes(String(day));
      li.classList.toggle('is-today', hoy);
      hoy ? li.setAttribute('aria-current', 'date') : li.removeAttribute('aria-current');
    });
  };
  if (statuses.length) { estado(); setInterval(estado, 60000); }

  // ---------- vídeo de cabecera: después de cargar; nunca con movimiento reducido, ahorro de datos ni red lenta ----------
  const media = $('[data-hero-media]');
  const btn = $('[data-vidbtn]');
  const c = navigator.connection;
  const slow = c && (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || ''));
  if (media && btn && !reduce && !slow) {
    window.addEventListener('load', () => {
      const v = document.createElement('video');
      v.src = matchMedia('(max-width: 40rem)').matches ? 'media/hero-480v.mp4' : 'media/hero-1280.mp4';
      Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
      v.addEventListener('playing', () => { v.classList.add('is-on'); btn.hidden = false; }, { once: true });
      media.appendChild(v);
      v.play().catch(() => {});
      let held = false;
      const label = $('[data-vidbtn-text]', btn);
      btn.addEventListener('click', () => {
        held = !held;
        held ? v.pause() : v.play().catch(() => {});
        btn.classList.toggle('is-paused', held);
        label.textContent = held ? 'Reproducir vídeo' : 'Pausar vídeo';
        btn.setAttribute('aria-label', label.textContent);
      });
      new IntersectionObserver(([e]) => { if (!held) (e.isIntersecting ? v.play().catch(() => {}) : v.pause()); }).observe(media);
    });
  }

  // ---------- vídeo de fondo en Ligas: bajo la capa azul, solo cerca de pantalla y con botón de pausa ----------
  $$('[data-bg-video]').forEach((sec) => {
    const vbtn = $('[data-bgbtn]', sec);
    if (!vbtn) return;
    if (reduce || slow) { vbtn.style.setProperty('display', 'none', 'important'); return; }
    let v = null, held = false;
    const label = $('[data-vidbtn-text]', vbtn);
    const start = () => {
      v = document.createElement('video');
      v.className = 'leagues__video';
      v.src = matchMedia('(max-width: 40rem)').matches ? sec.dataset.tall : sec.dataset.wide;
      Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
      v.addEventListener('playing', () => { v.classList.add('is-on'); vbtn.hidden = false; }, { once: true });
      sec.querySelector('.leagues__bg').after(v);
    };
    vbtn.addEventListener('click', () => {
      held = !held;
      held ? v.pause() : v.play().catch(() => {});
      vbtn.classList.toggle('is-paused', held);
      label.textContent = held ? 'Reproducir vídeo' : 'Pausar vídeo';
      vbtn.setAttribute('aria-label', label.textContent);
    });
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !v) start();
      if (v && !held) (e.isIntersecting ? v.play().catch(() => {}) : v.pause());
    }, { rootMargin: '200px 0px' }).observe(sec);
  });

  // ---------- selector de pistas: solo en escritorio; en móvil las dos pistas se ven apiladas ----------
  const sw = $('[data-switch]');
  if (sw) {
    const tabs = $$('[role="tab"]', sw);
    const panes = $$('.pane', sw);
    const cta = $('[data-court-cta]');
    const links = {
      cub: { href: cta.href, text: 'Pedir pista cubierta', type: 'cubierta' },
      ext: { href: 'https://wa.me/34665066202?text=Hola%2C%20quiero%20reservar%20una%20pista%20exterior%20en%20El%20Silo.%20D%C3%ADa%3A%20%C2%B7%20Hora%3A%20', text: 'Pedir pista exterior', type: 'exterior' },
    };
    const select = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
        $('#' + t.getAttribute('aria-controls')).hidden = !on;
      });
      const k = tab.id === 't-ext' ? 'ext' : 'cub';
      cta.href = links[k].href; cta.textContent = links[k].text; cta.dataset.ctaType = links[k].type;
      if (focus) tab.focus();
    };
    const desk = matchMedia('(min-width: 60.01rem)');
    const mode = () => {
      if (desk.matches) {
        panes.forEach((p, i) => { p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', tabs[i].id); });
        $('[data-tabs]', sw).hidden = false;
        sw.classList.add('is-live');
        select(tabs[0]);
      } else {
        panes.forEach((p) => { p.removeAttribute('role'); p.removeAttribute('aria-labelledby'); p.hidden = false; });
        $('[data-tabs]', sw).hidden = true;
        sw.classList.remove('is-live');
        cta.href = links.cub.href; cta.textContent = links.cub.text; cta.dataset.ctaType = links.cub.type;
      }
    };
    mode();
    desk.addEventListener('change', mode);
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        select(tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length], true);
      });
    });
  }

  // ---------- prepara tu reserva, con el precio de lo que eliges ----------
  const form = $('[data-builder]');
  if (form) {
    const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const dia = $('[data-dia]', form), hora = $('[data-hora]', form), warn = $('[data-warn]', form), text = $('input[name="text"]', form);
    const big = $('[data-quote-big]', form), quote = $('[data-quote-text]', form);
    const pad = (n) => String(n).padStart(2, '0');
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = (v) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
    const hoy = () => madrid().iso;
    dia.value = hoy(); dia.min = hoy();
    const fecha = () => parse(dia.value || hoy());
    const eur = (n) => (Math.round(n * 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' €';
    const jugadores = () => $('input[name="jug"]:checked', form).value;

    const precio = () => {
      const tarde = hora.value >= '14:00';
      const pista = tarde ? 24 : 20;
      const n = Number(jugadores()) || 4;
      big.textContent = eur(pista / n);
      quote.textContent = `Por jugador, entre ${n}. Pista de ${tarde ? 'tarde' : 'mañana'}: ${eur(pista)} los 90 minutos, luz incluida.`;
    };

    const sync = (avisoPrevio = '') => {
      const f = fecha(), esFinde = finde(f.getDay());
      const esHoy = iso(f) === hoy();
      const ahora = madrid().min;
      hora.querySelectorAll('option').forEach((o) => {
        const [hh, mm] = o.value.split(':').map(Number);
        o.disabled = (esFinde && o.hasAttribute('data-tarde')) || (esHoy && hh * 60 + mm <= ahora);
      });
      const libre = [...hora.options].find((o) => !o.disabled);
      if (!libre && esHoy) {
        const m = new Date(f); m.setDate(m.getDate() + 1); dia.value = iso(m);
        return sync('Hoy ya no quedan turnos. Te proponemos mañana.');
      }
      if (hora.selectedOptions[0] && hora.selectedOptions[0].disabled && libre) hora.value = libre.value;
      const avisoFinde = esFinde ? 'Los fines de semana abrimos de 10:00 a 13:30. ¿Te va bien por la mañana?' : '';
      warn.textContent = [avisoPrevio, avisoFinde].filter(Boolean).join(' ');
      precio();
    };
    dia.addEventListener('change', () => sync());
    form.addEventListener('change', (e) => { if (e.target !== dia) precio(); });
    sync();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = fecha();
      const jug = jugadores();
      const pista = $('input[name="pista"]:checked', form).value;
      text.value = `Hola, quiero reservar pista en El Silo. Día: ${DIAS[f.getDay()]} ${f.getDate()}/${f.getMonth() + 1} · Hora: ${hora.value} · Jugadores: ${jug} · Pista: ${pista}`;
      const url = `${form.action}?text=${encodeURIComponent(text.value)}`;
      track('booking_builder_submit', { cta_location: 'reservar', dia_semana: DIAS[f.getDay()], franja: hora.value >= '14:00' ? 'tarde' : 'manana', hora: hora.value, jugadores: jug, pista });
      track('click_whatsapp', { cta_location: 'reservar', cta_type: 'formulario' });
      // Con 'noopener' window.open siempre devuelve null y abriría WhatsApp dos veces: se corta el opener a mano.
      const w = window.open(url, '_blank');
      if (w) w.opener = null; else location.href = url;
    });
  }

  // ---------- una sola aparición al entrar en pantalla ----------
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('[data-reveal]').forEach((el) => io.observe(el));

  // ---------- barra móvil: se oculta con el hero, el formulario y la llamada final ----------
  const bar = $('[data-mbar]');
  const targets = ['#hero-cta', '[data-builder]', '#final-cta'].map((s) => $(s)).filter(Boolean);
  if (bar && targets.length) {
    const visible = new Set();
    const ob = new IntersectionObserver((es) => {
      es.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
      bar.classList.toggle('is-hidden', visible.size > 0);
    });
    targets.forEach((t) => ob.observe(t));
  }
})();
