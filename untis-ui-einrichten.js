// untis-ui-einrichten.js – Einrichten: QR-Code aus Untis lesen (Kamera/Bild, untis-qr.js), Schlüssel speichern, Seite
// „Untis einrichten“ (setup). Teil von UntisUI (untis-ui.js), lädt nach untis-ui-abgleich.js.
'use strict';

// ---------- QR-Code aus Untis ----------
// Inhalt übernehmen: nur der Untis-Mobile-Code dieser Schule. Danach sofort abgleichen und zum Plan wechseln.
function useQr(text) {
  const q = UM.parseQr(text),
    c = U.configure();
  try {
    if (!q) throw nerr('QR', 'Das ist nicht der QR-Code für Untis Mobile. Du findest ihn in Untis unter Profil → Freigaben → Zugriff über Untis Mobile.');
    if ((q.server && q.server.toLowerCase() !== c.server) || (q.school && q.school.toLowerCase() !== c.school)) throw nerr('QR', 'Dieser QR-Code gehört zu einer anderen Schule.');
    if (!q.user || !q.key) throw nerr('QR', 'Im QR-Code fehlen Benutzer oder Schlüssel. Lass ihn in Untis neu anzeigen.');
    saveKey(q.key); // prüft den Schlüssel, wirft bei ungültigem
  } catch (x) {
    return say('err', x.message);
  }
  uxSet({ mUser: q.user });
  doSync({ toPlan: true });
}
// Kamera im Dialog; schließt sich selbst, sobald ein passender Code erkannt ist
let cam = null;
function qrCamera() {
  const d = dlg();
  cur = null;
  d.className = 'un';
  d.innerHTML = `<h3>QR-Code scannen</h3><div class=dbody><video id=uqv class=un-qrv playsinline muted aria-label="Kamerabild"></video><p class=d id=uqm role=status>Halte die Kamera auf den QR-Code in Untis.</p></div><div class=bar><button type=button class=bt data-u=x>Abbrechen</button></div>`;
  Sheet.open();
  const c = (cam = UQ.camera($('#uqv'), (t) => !!UM.parseQr(t)));
  c.done.then(
    (t) => {
      if (cam === c) cam = null;
      if (!t) return;
      Sheet.close();
      useQr(t);
    },
    (x) => {
      if (cam === c) cam = null;
      const m = $('#uqm'),
        v = $('#uqv');
      if (v) v.hidden = true; // kein schwarzes Kamerabild, wenn die Kamera nicht geht
      if (m) {
        m.textContent = x.message || 'Die Kamera ließ sich nicht öffnen.';
        m.classList.add('bad');
      }
    },
  );
}

// ---------- Einrichten ----------
function setup() {
  const c = U.configure(),
    s = U.status(),
    x = ux(),
    hasKey = !!keyGet(),
    mob = mobOk(),
    um = U.unmapped(),
    names = [...new Set([...um, ...Object.keys(c.subjectMap)])].sort((a, b) => a.localeCompare(b, 'de')),
    busy = uiBusy || s.busy,
    ic = x.ical ? icalCheck(x.ical) : null,
    m = msg ? `<div class="un-msg ${msg.c}" role=status id=us-msg><span>${esc(msg.t)}</span></div>` : '<div id=us-msg></div>',
    groups = [...new Set(US.choices().map((q) => q[2]))],
    selOpts = (cu) => `<option value="">nicht zugeordnet</option>${groups.map((g) => `<optgroup label="${esc(g)}">${US.choices().filter((q) => q[2] === g).map(([id, n]) => `<option value="${esc(id)}"${cu === id ? ' selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}`;
  return `<div class=g><div class=un-nav><button type=button class=bt data-u=plan>‹ Plan</button><div class=wk><b>Untis einrichten</b></div></div>${m}</div>
<div class=g><h2>Mit dem QR-Code aus Untis</h2><p class=d>Öffne Untis im Browser (gaesdonck.webuntis.com), tippe oben rechts auf dein Profil, dann <i>Freigaben</i> und bei <i>Zugriff über Untis Mobile</i> auf <i>Anzeigen</i>. Scanne den QR-Code mit der Kamera oder mach ein Bildschirmfoto davon und wähle es hier aus.</p>
<div class=bar style="justify-content:flex-start;flex-wrap:wrap"><button type=button class="bt${mob ? '' : ' pr'}" data-u=qrcam${busy ? ' data-busy=1 disabled' : ''}>QR-Code scannen</button><button type=button class=bt data-u=qrimg${busy ? ' data-busy=1 disabled' : ''}>Bild wählen</button></div>
${mob ? `<p class=d>Eingerichtet für <b>${esc(x.mUser)}</b>.</p><div class=bar style="justify-content:flex-start;flex-wrap:wrap"><button type=button class="bt pr" data-u=dosync${busy ? ' data-busy=1 disabled' : ''}>Jetzt abgleichen</button><button type=button class=bt data-u=mkeyrm>Abmelden</button></div>` : ''}
<small class=d>Der QR-Code wird nur auf diesem Gerät gelesen, ohne Server. Der Schlüssel bleibt hier und landet nie in der Sicherung; an Untis geht nur ein Einmalcode, der nach 30 Sekunden verfällt. <button type=button class=lk data-a=dsg>Datenschutz</button></small>
<details style="margin-top:10px"><summary>Von Hand eintragen</summary><p class=d>Die Felder <i>Benutzer</i> und <i>Schlüssel</i> stehen unter dem QR-Code in Untis.</p>
<input id=us-mu data-uf=muser value="${esc(x.mUser)}" placeholder="Benutzer" autocomplete=off autocapitalize=off spellcheck=false>
<input type=password id=us-mk data-uf=mkey placeholder="${hasKey ? 'Schlüssel gespeichert, zum Ersetzen neu eingeben' : 'Schlüssel'}" autocomplete=off autocapitalize=off style="margin-top:8px">
<small id=us-mk-info class=d>${hasKey ? 'Schlüssel ist auf diesem Gerät gespeichert.' : ''}</small>
<div class=bar style="justify-content:flex-start;flex-wrap:wrap"><button type=button class=bt data-u=mtest>Schlüssel testen</button><button type=button class=bt data-u=dosync${busy ? ' data-busy=1 disabled' : ''}>Abgleichen</button></div></details></div>
<div class=g><h2>Fächer zuordnen</h2><p class=d>Die App erkennt Kürzel wie <i>D G1</i>, <i>E5 L1</i> oder <i>PKKU</i> selbst: Grundkurse eines Fachs gehören zusammen, Leistungskurse sind eigene Gruppen. ${names.length ? 'Nicht erkannte Namen kannst du hier von Hand zuordnen.' : 'Im Moment ist alles erkannt.'}</p>${names.map((n) => `<div class=ir><span class=un-map>${esc(n)}</span><select data-uf=map data-n="${esc(n)}" aria-label="Fach für ${esc(n)}">${selOpts(own(c.subjectMap, n) ? c.subjectMap[n] : '')}</select></div>`).join('')}</div>
<div class=g><h2>Daten</h2><p class=d>${s.lessons} Stunden und ${hws().length} Hausaufgaben gespeichert${s.lastSync ? ', Stand ' + stamp(s.lastSync) : ''}. Sie sind Teil der Sicherungsdatei im Menü (ohne Zugangsdaten).</p><div class=bar style="justify-content:flex-start"><button type=button class=bt data-u=rmdata style="color:var(--no)">Alle Untis-Daten löschen</button></div></div>
<div class=g><details><summary>Andere Wege</summary>
<p class=d>Nur falls der QR-Code nicht klappt. Der Kalender-Link liefert nur den Stundenplan, keine Hausaufgaben; er läuft, wenn kein Schlüssel eingerichtet ist oder der Abgleich damit scheitert.</p>
<h4>Stundenplan: Kalender-Link</h4><p class=d>In Untis <i>Profil → Freigaben → Kalender publizieren</i>, den Link kopieren und hier einfügen.</p>
<input type=url id=us-ical data-uf=ical placeholder="https://gaesdonck.webuntis.com/WebUntis/…" value="${esc(x.ical)}" autocomplete=off autocapitalize=off>
<small id=us-ical-info class="d${ic && ic.err ? ' bad' : ''}">${ic ? (ic.err ? esc(ic.err) : 'Link erkannt.') : 'Der Link ist wie ein Passwort für deinen Stundenplan: nicht weitergeben.'}</small>
<h4>ICS-Datei</h4><p class=d>Nur Stundenplan, einmalig. Die Datei wird nur in deinem Browser gelesen.</p><div class=bar style="justify-content:flex-start"><button type=button class=bt data-u=ics>ICS-Datei wählen</button></div>
<h4>Verbindung</h4><p class=d>Prüft, ob der Worker erreichbar ist und diese Seite (${esc(location.origin)}) zulässt.</p><div class=bar style="justify-content:flex-start"><button type=button class=bt data-u=ptest>Verbindung prüfen</button></div>
</details></div>`;
}
