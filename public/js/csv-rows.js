// The rows of a pasted client or stock list (1.0.98). Excel in Europe writes ; between the columns, a copy from a sheet
// writes tabs, and every program names its columns its own way: such a list imported nothing, or lost the phones in silence.
(function () {
  var COLUMNS = {
    name: 'name fullname clientname customername client customer nom nomcomplet nomduclient kunde kundenname nombrecompleto nome nomecompleto nomecliente cliente naam klant klantnaam ชื่อ ชื่อลูกค้า itemname item',
    first: 'firstname first givenname forename prenom vorname nombre voornaam primeironome',
    last: 'lastname last surname familyname nomdefamille nachname familienname apellido apellidos cognome achternaam sobrenome นามสกุล',
    email: 'email mail emailaddress adresseemail courriel emailadresse correo correoelectronico enderecodeemail อีเมล',
    phone: 'phone phonenumber mobile mobilephone mobilenumber cell cellphone telephone tel telefon telefonnummer handy portable numerodetelephone telefono movil celular telefone cellulare telefoon telefoonnummer mobiel เบอร์โทร โทรศัพท์ เบอร์โทรศัพท์',
    dob: 'dob dateofbirth birthdate birthday datedenaissance geburtsdatum fechadenacimiento datadinascita geboortedatum datadenascimento วันเกิด',
    allergies: 'allergies allergy allergien allergie alergias allergieen แพ้',
    notes: 'notes note comments comment remarques notizen bemerkungen notas opmerkingen observacoes หมายเหตุ',
    medical_history: 'medicalhistory medicalnotes',
  };
  var plain = function (h) { return h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[\s_.:*'’"()\/-]/g, ''); };
  var columnOf = function (h) { var p = plain(h); return Object.keys(COLUMNS).find(function (k) { return COLUMNS[k].normalize('NFC').split(' ').indexOf(p) >= 0; }); };

  // the cells, line by line; quotes may hold the separator, "" and line breaks
  function cells(text) {
    var first = text.split(/\r?\n/, 1)[0];
    var sep = [',', ';', '\t'].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
    var out = [[]], cur = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) { if (c !== '"') cur += c; else if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; }
      else if (c === '"' && !cur.trim()) { quoted = true; cur = ''; }
      else if (c === sep) { out[out.length - 1].push(cur.trim()); cur = ''; }
      else if (c === '\n') { out[out.length - 1].push(cur.trim()); cur = ''; out.push([]); }
      else cur += c;
    }
    out[out.length - 1].push(cur.trim());
    return out.filter(function (l) { return l.some(Boolean); });
  }

  // birth dates as YYYY-MM-DD. 03/04/1990: the other rows tell whether the day comes first; if none does, it is not
  // guessed (a wrong age matters) and goes into the notes as it was written.
  function birthDates(rows) {
    var read = rows.map(function (r) { return /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(r.dob || ''); });
    var dayFirst = read.some(function (m) { return m && +m[1] > 12; }), monthFirst = read.some(function (m) { return m && +m[2] > 12; });
    rows.forEach(function (r, i) {
      if (!r.dob) return;
      var m = read[i], iso = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(r.dob), y, mo, d;
      if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; }
      else if (m && (dayFirst !== monthFirst || m[1] === m[2])) { y = +m[3]; mo = +(monthFirst ? m[1] : m[2]); d = +(monthFirst ? m[2] : m[1]); }
      if (y > 2400) y -= 543;   // a Thai year
      var date = new Date(Date.UTC(y, mo - 1, d));
      if (y > 1900 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && date <= new Date()) r.dob = date.toISOString().slice(0, 10);
      else { r.notes = [r.notes, 'Date of birth in the list: ' + r.dob].filter(Boolean).join('\n'); r.dob = ''; }
    });
  }

  window.parseCsvRows = function (text) {
    var lines = cells(String(text || '').replace(/^\ufeff/, '').trim());
    if (lines.length < 2) return [];
    var keys = lines[0].map(columnOf);
    var rows = lines.slice(1).map(function (l) {
      var row = {}, known = {};
      lines[0].forEach(function (h, i) {
        row[h.toLowerCase()] = l[i] || '';
        if (keys[i] && !known[keys[i]]) known[keys[i]] = l[i] || '';
      });
      // "Nom" next to "Prénom" is the family name; "Nome" next to "Cognome" is the first name
      var first = known.first, last = known.last, name = known.name;
      row.name = (first && last ? [first, last] : first ? [first, name] : last ? [name, last] : [name]).filter(Boolean).join(' ');
      ['email', 'phone', 'dob', 'allergies', 'notes', 'medical_history'].forEach(function (k) { if (keys.indexOf(k) >= 0) row[k] = known[k] || ''; });
      return row;
    }).filter(function (r) { return r.name; });
    birthDates(rows);
    return rows;
  };
})();
