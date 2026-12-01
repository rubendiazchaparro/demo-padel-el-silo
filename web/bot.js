// Asistente de reservas (demo). Consulta un calendario de ejemplo con el horario real del club
// y termina abriendo WhatsApp con la reserva escrita. No envía datos a ningún servidor.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const panel = $('[data-bot]');
  const fab = $('[data-bot-open]');
  if (!panel || !fab) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const log = $('[data-bot-log]', panel);
  const choices = $('[data-bot-choices]', panel);
  const WA = 'https://wa.me/34665066202';
  const track = (event, params) => (window.dataLayer = window.dataLayer || []).push({ event, ...params });

  // ---------- calendario ----------
  // Pistas del club (DEMO) y turnos de 90 minutos dentro del horario real.
  const PISTAS = [
    { id: 'c1', tipo: 'cubierta', nombre: 'Pista cubierta 1' },
    { id: 'c2', tipo: 'cubierta', nombre: 'Pista cubierta 2' },
    { id: 'e1', tipo: 'exterior', nombre: 'Pista exterior 1' },
    { id: 'e2', tipo: 'exterior', nombre: 'Pista exterior 2' },
  ];
  const TURNOS = [
    { ini: '10:00', fin: '11:30', tarde: false },
    { ini: '11:30', fin: '13:00', tarde: false },
    { ini: '16:00', fin: '17:30', tarde: true },
    { ini: '17:30', fin: '19:00', tarde: true },
    { ini: '19:00', fin: '20:30', tarde: true },
    { ini: '20:30', fin: '22:00', tarde: true },
  ];
  const PRECIO = { manana: 20, tarde: 24 };
  // Enlaces de pago de Stripe (Payment Links). Vacíos: el bot solo ofrece pagar en el club.
  // Al pasar a producción: enlaces del club en modo real y MODO_PRUEBA = false.
  const PAGO = {
    manana: 'https://buy.stripe.com/test_28E14oeYAbs63Z01U66wE00', // 20 €, modo prueba
    tarde: 'https://buy.stripe.com/test_bJe5kEaIk8fU0MO8iu6wE01', // 24 €, modo prueba
  };
  const MODO_PRUEBA = true;
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  // [PENDIENTE: festivos y cierres del club, en formato 'AAAA-MM-DD']
  const FESTIVOS = [];

  // Fecha y hora de Madrid, sin depender de la zona horaria del visitante.
  const ahora = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { fecha: Date.UTC(+p.year, +p.month - 1, +p.day), min: +p.hour * 60 + +p.minute };
  };
  const DIA_MS = 86400000;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const minutos = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const diaSemana = (t) => new Date(t).getUTCDay();
  const esFinde = (t) => [0, 6].includes(diaSemana(t));
  const nombreDia = (t, hoy) => {
    const d = new Date(t);
    if (t === hoy) return 'Hoy';
    if (t === hoy + DIA_MS) return 'Mañana';
    return `${DIAS_CORTOS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
  };
  const fechaLarga = (t) => { const d = new Date(t); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };

  // Ocupación de ejemplo, estable: la misma pista, día y turno dan siempre el mismo resultado.
  const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
  const pedidas = new Set(); // reservas pedidas en esta visita
  const ocupada = (t, turno, pista) => {
    if (pedidas.has(`${iso(t)}|${turno.ini}|${pista.id}`)) return true;
    // Más ocupación a última hora de la tarde y el fin de semana, como en un club real.
    const base = esFinde(t) ? 0.45 : turno.tarde ? (minutos(turno.ini) >= 19 * 60 ? 0.6 : 0.3) : 0.2;
    return hash(`${iso(t)}|${turno.ini}|${pista.id}`) < base;
  };

  // Estado de un turno para un tipo de pista: cerrado, pasado, completo o libre (con pistas libres).
  const estadoTurno = (t, turno, tipo) => {
    const { fecha, min } = ahora();
    if (FESTIVOS.includes(iso(t))) return { estado: 'cerrado', texto: 'Cerrado (festivo)' };
    if (turno.tarde && esFinde(t)) return { estado: 'cerrado', texto: 'Cerrado' };
    if (t < fecha || (t === fecha && minutos(turno.ini) <= min)) return { estado: 'pasado', texto: 'Ya ha pasado' };
    const libres = PISTAS.filter((p) => (tipo === 'igual' || p.tipo === tipo) && !ocupada(t, turno, p));
    if (!libres.length) return { estado: 'completo', texto: 'Completo' };
    return { estado: 'libre', libres, texto: libres.length === 1 ? 'Libre: 1 pista' : `Libre: ${libres.length} pistas` };
  };
  const huecosDia = (t, tipo) => TURNOS.filter((tu) => estadoTurno(t, tu, tipo).estado === 'libre').length;

  // ---------- conversación ----------
  const r = {}; // reserva en curso
  let busy = false;

  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const bubble = (html, who = 'bot') => {
    const el = document.createElement('div');
    el.className = `msg msg--${who}`;
    el.innerHTML = html;
    log.appendChild(el);
    scroll();
    return el;
  };
  const say = (html) => new Promise((res) => {
    if (reduce) { bubble(html); return res(); }
    const t = bubble('<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span><span class="visually-hidden">Escribiendo…</span>');
    t.classList.add('msg--typing');
    setTimeout(() => { t.remove(); bubble(html); res(); }, 550);
  });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Opciones: [{ label, sub?, disabled?, onPick }]
  const offer = (opts, layout = 'chips') => {
    choices.innerHTML = '';
    choices.className = `bot__choices bot__choices--${layout}`;
    opts.forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt' + (o.state ? ` opt--${o.state}` : '');
      b.innerHTML = `<span class="opt__label">${esc(o.label)}</span>${o.sub ? `<span class="opt__sub">${esc(o.sub)}</span>` : ''}`;
      if (o.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
      b.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        choices.innerHTML = '';
        bubble(esc(o.echo || o.label), 'me');
        try { await o.onPick(); } finally { busy = false; }
      });
      choices.appendChild(b);
    });
    const first = choices.querySelector('button:not([disabled])');
    if (first && panel.contains(document.activeElement)) first.focus({ preventScroll: true });
  };

  const menu = async (texto) => {
    await say(texto || '¿En qué te ayudo?');
    offer([
      { label: 'Reservar pista', onPick: pedirDia },
      { label: 'Ver horario', onPick: horario },
      { label: 'Precios', onPick: precios },
      { label: 'Hablar con el club', onPick: humano },
    ]);
  };

  const horario = async () => {
    await say('Abrimos de lunes a viernes de 10:00 a 13:30 y de 16:00 a 22:30. Sábados y domingos, de 10:00 a 13:30.');
    await menu('¿Algo más?');
  };
  const precios = async () => {
    await say('La pista de 90 minutos cuesta 20 € por la mañana y 24 € por la tarde, con la luz incluida. Entre cuatro, 5 € o 6 € cada uno. La pala se alquila por 2 €.');
    await menu('¿Te busco hueco?');
  };
  const humano = async () => {
    await say('Te abro WhatsApp para que hables directamente con el club.');
    abrirWhatsApp('Hola, tengo una consulta sobre el Club de Pádel El Silo.');
    offer([{ label: 'Volver al inicio', onPick: () => menu() }]);
  };

  const pedirDia = async () => {
    const { fecha } = ahora();
    await say('¿Qué día quieres jugar? Te marco cuántos turnos quedan libres.');
    const dias = Array.from({ length: 8 }, (_, i) => fecha + i * DIA_MS);
    offer(dias.map((t) => {
      const n = huecosDia(t, 'igual');
      return {
        label: nombreDia(t, fecha),
        sub: n ? (n === 1 ? '1 turno libre' : `${n} turnos libres`) : 'Sin huecos',
        state: n ? 'libre' : 'completo',
        disabled: !n,
        echo: fechaLarga(t),
        onPick: () => { r.dia = t; return pedirTipo(); },
      };
    }), 'days');
  };

  const pedirTipo = async () => {
    await say(`Perfecto, ${esc(fechaLarga(r.dia))}. ¿Qué pista prefieres?`);
    const op = (tipo, label) => {
      const n = huecosDia(r.dia, tipo);
      return { label, sub: n ? (n === 1 ? '1 turno libre' : `${n} turnos libres`) : 'Completo ese día', state: n ? 'libre' : 'completo', disabled: !n, onPick: () => { r.tipo = tipo; return pedirTurno(); } };
    };
    offer([op('cubierta', 'Cubierta'), op('exterior', 'Exterior'), op('igual', 'Me da igual'), { label: 'Cambiar de día', onPick: pedirDia }]);
  };

  const pedirTurno = async () => {
    const txtTipo = r.tipo === 'igual' ? 'cualquier pista' : `pista ${r.tipo}`;
    await say(`Esta es la disponibilidad de ${esc(txtTipo)} para el ${esc(fechaLarga(r.dia))}:`);
    const opts = TURNOS.map((tu) => {
      const e = estadoTurno(r.dia, tu, r.tipo);
      return {
        label: `${tu.ini} a ${tu.fin}`,
        sub: e.texto,
        state: e.estado,
        disabled: e.estado !== 'libre',
        echo: `De ${tu.ini} a ${tu.fin}`,
        onPick: () => { r.turno = tu; r.pista = e.libres[0]; return pedirJugadores(); },
      };
    });
    opts.push({ label: 'Cambiar de pista', onPick: pedirTipo }, { label: 'Cambiar de día', onPick: pedirDia });
    offer(opts, 'slots');
  };

  const pedirJugadores = async () => {
    // Se vuelve a comprobar por si el turno ha pasado mientras se elegía.
    if (estadoTurno(r.dia, r.turno, r.tipo).estado !== 'libre') {
      await say('Ese turno acaba de dejar de estar disponible. Elige otro, por favor.');
      return pedirTurno();
    }
    await say(`Queda libre la ${esc(r.pista.nombre.toLowerCase())}. ¿Cuántos vais a jugar?`);
    offer([2, 3, 4].map((n) => ({ label: `${n} jugadores`, onPick: () => { r.jug = n; return resumen(); } })).concat({ label: 'Aún no lo sé', onPick: () => { r.jug = 0; return resumen(); } }));
  };

  const euros = (n) => (Math.round(n * 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' €';
  const resumen = async () => {
    const precio = r.turno.tarde ? PRECIO.tarde : PRECIO.manana;
    const cada = r.jug ? ` (${euros(precio / r.jug)} cada uno)` : '';
    await say(`<strong>Tu reserva</strong><br>${esc(r.pista.nombre)}<br>${esc(fechaLarga(r.dia))}, de ${r.turno.ini} a ${r.turno.fin}<br>${r.jug ? `${r.jug} jugadores` : 'Jugadores por confirmar'}<br>Precio: ${euros(precio)}${cada}, luz incluida.`);
    await pedirPago();
  };

  // ---------- pago: online (Stripe) o en el club ----------
  const pedirPago = async () => {
    const online = PAGO[r.turno.tarde ? 'tarde' : 'manana'];
    await say(online ? '¿Cómo quieres pagar? Puedes pagar ahora con tarjeta o hacerlo en el club al llegar.' : '¿Cómo quieres pagar? Se paga en el club al llegar.');
    const opts = [];
    if (online) opts.push({ label: 'Pagar ahora con tarjeta', sub: 'Pago seguro con Stripe', state: 'go', onPick: pagarOnline });
    opts.push(
      { label: 'Pagar en el club en efectivo', onPick: () => enviar('en el club, en efectivo') },
      { label: 'Pagar en el club con tarjeta', onPick: () => enviar('en el club, con tarjeta') },
      { label: 'Cambiar la hora', onPick: pedirTurno },
      { label: 'Empezar de nuevo', onPick: () => menu() },
    );
    offer(opts, 'pay');
  };

  const textoReserva = (res, pago) => {
    const d = new Date(res.dia);
    return `Hola, quiero reservar en El Silo. ${res.pista.nombre}. Día: ${DIAS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}. Hora: ${res.turno.ini} a ${res.turno.fin}. Jugadores: ${res.jug || 'aún no lo sé'}. Pago: ${pago}.`;
  };

  const abrirWhatsApp = (texto) => {
    const url = `${WA}?text=${encodeURIComponent(texto)}`;
    const w = window.open(url, '_blank');
    if (w) w.opener = null; else location.href = url;
  };
  const enviar = async (pago) => {
    pedidas.add(`${iso(r.dia)}|${r.turno.ini}|${r.pista.id}`);
    track('booking_bot_submit', { dia: iso(r.dia), hora: r.turno.ini, pista: r.pista.id, jugadores: r.jug, pago });
    track('click_whatsapp', { cta_location: 'bot', cta_type: 'reserva_bot' });
    abrirWhatsApp(textoReserva(r, pago));
    await say('Listo. Te he abierto WhatsApp con la reserva escrita: solo tienes que enviarla y el club te la confirma. Pagas al llegar.');
    offer([{ label: 'Reservar otra pista', onPick: pedirDia }, { label: 'Volver al inicio', onPick: () => menu() }]);
  };

  // Se guarda la reserva antes de ir a Stripe para recuperarla al volver.
  const CLAVE = 'elsilo-reserva';
  const guardar = (res) => { try { localStorage.setItem(CLAVE, JSON.stringify(res)); } catch (e) { /* sin almacenamiento: se pierde el resumen */ } };
  const recuperar = () => { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { return null; } };
  const olvidar = () => { try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ } };

  const pagarOnline = async () => {
    const franja = r.turno.tarde ? 'tarde' : 'manana';
    const ref = `ES-${iso(r.dia).replace(/-/g, '')}-${r.turno.ini.replace(':', '')}-${r.pista.id}`;
    guardar({ dia: r.dia, turno: r.turno, pista: r.pista, jug: r.jug, ref, ts: Date.now() });
    track('begin_checkout', { value: PRECIO[franja], currency: 'EUR', ref });
    await say(`Te llevo a la pasarela de pago de Stripe. ${MODO_PRUEBA ? 'Es una demo en modo prueba: paga con la tarjeta 4242 4242 4242 4242, cualquier fecha futura y cualquier CVC. No se cobra nada.' : ''}`);
    setTimeout(() => { location.href = `${PAGO[franja]}?client_reference_id=${encodeURIComponent(ref)}`; }, reduce ? 300 : 1400);
  };

  // Al volver de Stripe (?pago=ok o ?pago=cancelado) se retoma la conversación.
  const volverDePago = async () => {
    const q = new URLSearchParams(location.search);
    const estado = q.get('pago');
    if (!estado) return;
    const res = recuperar();
    history.replaceState(null, '', location.pathname + location.hash);
    if (!res || !res.turno) {
      // Pago hecho desde otro navegador o sin almacenamiento: se confirma con la referencia de Stripe.
      if (estado !== 'ok') return;
      const ref = q.get('session_id') || 'sin referencia';
      open(fab, true);
      await say(`<strong>Pago recibido${MODO_PRUEBA ? ' (modo prueba)' : ''}</strong><br>Referencia de pago: ${esc(ref.slice(0, 24))}`);
      await say('Envía la confirmación por WhatsApp con el día y la hora que reservaste para que el club te guarde la pista.');
      offer([{ label: 'Enviar confirmación por WhatsApp', state: 'go', onPick: async () => {
        abrirWhatsApp(`Hola, he pagado online una reserva en El Silo. Referencia de pago: ${ref}. Día y hora: `);
        await say('Hecho. El club la comprueba y te confirma la pista.');
        offer([{ label: 'Volver al inicio', onPick: () => menu() }]);
      } }]);
      return;
    }
    open(fab, true);
    if (estado === 'ok') {
      olvidar();
      const sesion = q.get('session_id') || res.ref;
      Object.assign(r, res);
      pedidas.add(`${iso(res.dia)}|${res.turno.ini}|${res.pista.id}`);
      track('purchase', { value: PRECIO[res.turno.tarde ? 'tarde' : 'manana'], currency: 'EUR', transaction_id: sesion });
      await say(`<strong>Pago recibido${MODO_PRUEBA ? ' (modo prueba)' : ''}</strong><br>${esc(res.pista.nombre)}<br>${esc(fechaLarga(res.dia))}, de ${res.turno.ini} a ${res.turno.fin}<br>Referencia: ${esc(res.ref)}`);
      await say('Último paso: envía la confirmación por WhatsApp para que el club te guarde la pista.');
      offer([
        { label: 'Enviar confirmación por WhatsApp', state: 'go', onPick: async () => {
          track('click_whatsapp', { cta_location: 'bot', cta_type: 'reserva_pagada' });
          abrirWhatsApp(textoReserva(res, `pagado online con tarjeta (referencia ${res.ref})`));
          await say('Hecho. El club tiene tu reserva y el pago. ¡Nos vemos en la pista!');
          offer([{ label: 'Reservar otra pista', onPick: pedirDia }, { label: 'Volver al inicio', onPick: () => menu() }]);
        } },
      ]);
    } else {
      Object.assign(r, res);
      await say('El pago no se ha completado y no se te ha cobrado nada. ¿Lo intentamos otra vez o prefieres pagar en el club?');
      await pedirPago();
    }
  };

  // ---------- abrir y cerrar ----------
  let started = false, opener = null;
  const open = (from, quiet) => {
    opener = from || fab;
    if (quiet) started = true;
    panel.hidden = false;
    document.documentElement.classList.add('bot-open');
    fab.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => panel.classList.add('is-open'));
    track('bot_open', { cta_location: opener && opener.closest('[data-mbar]') ? 'barra_movil' : 'pagina' });
    if (!started) { started = true; menu('¡Hola! Soy el asistente de reservas del Club de Pádel El Silo. Te enseño qué pistas quedan libres y te dejo la reserva lista en WhatsApp.'); }
    setTimeout(() => (choices.querySelector('button:not([disabled])') || $('[data-bot-close]', panel)).focus({ preventScroll: true }), reduce ? 0 : 650);
  };
  const close = () => {
    panel.classList.remove('is-open');
    document.documentElement.classList.remove('bot-open');
    fab.setAttribute('aria-expanded', 'false');
    setTimeout(() => { panel.hidden = true; }, reduce ? 0 : 220);
    if (opener) opener.focus({ preventScroll: true });
  };

  fab.hidden = false;
  fab.setAttribute('aria-expanded', 'false');
  fab.addEventListener('click', () => (panel.hidden ? open(fab) : close()));
  $('[data-bot-close]', panel).addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) close(); });

  // Los botones generales de «Reservar … por WhatsApp» abren el asistente; sin JavaScript siguen abriendo WhatsApp.
  $$('a[href*="quiero%20reservar%20pista%20en%20El%20Silo"]').forEach((a) => {
    a.setAttribute('aria-haspopup', 'dialog');
    a.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      open(a);
    });
  });

  volverDePago();
})();
