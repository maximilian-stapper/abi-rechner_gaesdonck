// events.js – alle Eingaben der App an einer Stelle (ein Hörer je Ereignis am document):
// click: Tabs (data-t), Kurs antippen (data-e → dialogs.js edit), Einrichtung (data-c, data-r) und Aktionen data-a
// (Liste: Obsidian „Abi-Rechner Aktionen-Referenz“); change: Felder der Einrichtung und Dateiauswahl; input: Vorschau
// im Noten-Dialog; keydown: Enter/Leertaste auf Feldern der Kurstabelle (.cell).
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-a],[data-e],[data-t],[data-c],[data-r]');
  if (!t) return;
  const d = t.dataset,
    a = d.a;
  if (d.t !== undefined) {
    // Tab bzw. Halbjahr: Markierung sofort, Inhalt ein Bild später (motion.js)
    tab = d.t == 'ov' || d.t == 'ab' ? d.t : +d.t;
    Motion.tap(t, render);
  } else if (d.e) edit(d.e);
  else if (d.c) {
    const [id, i] = d.c.split('.');
    const c = (W.cells[id] = W.cells[id] || ['', '', '', '']),
      v = CODES[(CODES.indexOf(c[i]) + 1) % 5];
    c[i] = v;
    t.dataset.v = v;
    t.textContent = v || '·';
  } else if (d.r) {
    // Einrichtung: Tipp auf den Fachnamen füllt die ganze Zeile (wizard.js rowNext). Einzelne Felder bleiben antippbar.
    const id = d.r,
      c = (W.cells[id] = W.cells[id] || ['', '', '', '']);
    rowNext(c).forEach((v, i) => {
      c[i] = v;
      const el = document.querySelector(`[data-c="${id}.${i}"]`);
      if (el) {
        el.dataset.v = v;
        el.textContent = v || '·';
      }
    });
  } else if (a == 'sc') actv(t);
  else if (a == 'pc') pick(d.p);
  else if (a == 'cx') Sheet.close();
  else if (a == 'ck') {
    // Zulassungs-Check auf- bzw. zuklappen (views.js ckCard), ohne die Seite neu zu zeichnen
    ckOpen = !ckOpen;
    const c = t.closest('.ov-ck');
    Motion.run('platz', c); // Kästen darunter rutschen weich nach (motion-platz.js)
    c.classList.toggle('open', ckOpen);
    c.classList.add('ck-anim'); // nur jetzt einblenden, nicht bei jedem späteren Neuzeichnen
    t.setAttribute('aria-expanded', ckOpen);
  }
  else if (a == 'sv') saveEdit(d.k);
  else if (a == 'xe') {
    // Abitur-Tab: Prüfungsfeld antippen öffnet die Farbskala (dialogs.js xedit), data-x = "n.s" bzw. "n.m"
    const [n, f] = d.x.split('.');
    xedit(+n, f);
  } else if (a == 'xsv') saveX(+d.n);
  else if (a == 'ziel') zedit(); // Wunschnote festlegen (Übersicht, Abitur-Tab)
  else if (a == 'zb') {
    // Box „Wunschnote“ in der Übersicht auf- bzw. zuklappen (views.js zielBox), ohne die Seite neu zu zeichnen
    zbOpen = !zbOpen;
    const b = t.closest('.zb');
    Motion.run('platz', b);
    b.classList.toggle('open', zbOpen);
    b.classList.add('zb-anim'); // nur jetzt einblenden, nicht bei jedem späteren Neuzeichnen
    t.setAttribute('aria-expanded', zbOpen);
    b.querySelector('.zb-x').innerHTML = zbOpen ? zbBody() : '';
  } else if (a == 'zcopy') KiText.copy(t); // Text für die eigene KI kopieren bzw. teilen (prompt.js)
  else if (a == 'zshare') KiText.share(t);
  else if (a == 'zs') saveZ(d.z);
  else if (a == 'menu') menu();
  else if (a == 'dsg') privacy();
  else if (a && a.startsWith('cb')) Cloud.act(a, t); // automatische Sicherung (cloud.js)
  else if (a == 'am') {
    $('#mr').insertAdjacentHTML('beforeend', mrow({ n: '' }));
    actv($('#mr').lastElementChild.querySelector('.sc'));
  } else if (a == 'as') {
    $('#sr').insertAdjacentHTML('beforeend', srow(''));
    actv($('#sr').lastElementChild.querySelector('.sc'));
  }
  else if (a == 'next') {
    // Einrichtung: 0 Abiturjahrgang → 1 Fächer → 2 Abiturfächer
    if (step == 0 && !W.y) {
      $('#msg').textContent = 'Bitte wähle dein Abiturjahr.';
      return;
    }
    step = Math.min(2, step + 1);
    wiz();
    scrollTo(0, 0);
  } else if (a == 'prev') {
    step = Math.max(0, step - 1);
    wiz();
    scrollTo(0, 0);
  } else if (a == 'back') {
    W = null;
    impInfo = null;
    step = 0;
    render();
  } else if (a == 'fin') finish();
  else if (a == 'ysv') {
    // Nur den Abiturjahrgang speichern (die Prüfungsordnung ändert sich dadurch nicht)
    st.y = W.y;
    st.q1alt = !!W.q1alt;
    fit(st);
    W = null;
    step = 0;
    save();
    render();
  } else if (a == 'acok') {
    // Hinweis zur Advanced Class ab 2030 gelesen (views.js acCard): alte Noten der Advanced Class verwerfen
    delete st.acAlt;
    save();
    render();
  } else if (a == 'wz' || a == 'yr') {
    // Einrichtung öffnen (Menü) bzw. Abiturjahrgang nachtragen (Hinweis in der Übersicht)
    Sheet.close();
    W = null;
    step = 0;
    wiz();
    scrollTo(0, 0);
  } else if (a == 'ex') {
    const u = URL.createObjectURL(
        new Blob([JSON.stringify({ ...st, untis: Untis.backup() })], { type: 'application/json' }),
      ),
      l = document.createElement('a');
    l.href = u;
    l.download = 'abi-rechner-sicherung.json';
    l.click();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  } else if (a == 'im') $('#fi').click();
  else if (a == 'lp') $('#lf').click();
  else if (
    a == 'rs' &&
    confirm('Wirklich alle Fächer, Noten und Untis-Daten auf diesem Gerät löschen?')
  ) {
    Cloud.wipe();
    try {
      localStorage.removeItem(K);
    } catch (x) {}
    Untis.reset();
    UntisUI.wipe();
    UntisUI.defaults();
    st = null;
    tab = 'ov';
    W = null;
    step = 0;
    Sheet.close();
    wiz();
  }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id == 'yr' || t.id == 'q1alt') {
    // Abiturjahrgang (Einrichtung, Schritt 1): Regeln sofort anpassen (Projektkurs-Zeile, 5. Abiturfach)
    if (t.id == 'yr') W.y = +t.value || undefined;
    else W.q1alt = t.checked;
    if (!(W.y >= NEU_AB && W.y <= NEU_AB + 1)) W.q1alt = false;
    fit(W);
    wiz();
  } else if (t.id == 'vk') {
    W.vk = Math.min(12, Math.max(0, Math.round(+t.value) || 0));
    t.value = W.vk;
  } else if (t.id == 'ac') {
    // Advanced Class ab 2030 (EF bis Q2.2): zählt wie Vertiefungskurse nur zu den belegten Kursen
    W.ac = t.checked;
  } else if (t.id == 'lf' && t.files[0]) {
    const fl = t.files[0],
      r = new FileReader();
    t.value = '';
    r.onload = () => lupoImport(r.result);
    r.onerror = () => alert('Die Datei konnte nicht gelesen werden.');
    r.readAsArrayBuffer(fl);
  } else if (t.id == 'fi' && t.files[0]) {
    const fl = t.files[0],
      r = new FileReader();
    t.value = '';
    r.onload = () => {
      try {
        const s = JSON.parse(r.result);
        if (!s.cells || !s.g) throw 0;
        const u = s.untis; // Untis-Daten gehören nicht in st; ältere Sicherungen haben sie nicht und lassen die vorhandenen unberührt
        delete s.untis;
        st = migrate(s);
        if (u) {
          Untis.restore(u);
          UntisUI.defaults(); // feste Adressen auffüllen, falls die Sicherung sie nicht enthält
        }
        W = null;
        step = 0;
        Cloud.fresh(); // der geladene Stand soll den zuletzt gesicherten nicht überschreiben
        save();
        Sheet.close();
        tab = 'ov';
        render();
      } catch (x) {
        alert('Diese Datei ist keine gültige Sicherung.');
      }
    };
    r.readAsText(fl);
  }
});
// Gewicht einer mündlichen Note geändert: Vorschau im Noten-Dialog neu rechnen (dialogs.js preview)
document.addEventListener('input', (e) => {
  if (e.target.closest('#mr')) preview();
});
document.addEventListener('keydown', (e) => {
  if ((e.key == 'Enter' || e.key == ' ') && e.target.matches('.cell')) {
    e.preventDefault();
    e.target.click();
  }
});
