// 1.0.98: a client list from Excel, a sheet or another program (public/js/csv-rows.js)
import { it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const window = {};
new Function('window', fs.readFileSync(path.join(process.cwd(), 'public/js/csv-rows.js'), 'utf8'))(window);
const parse = window.parseCsvRows;

it('reads semicolons, tabs, commas, quotes and line breaks in quotes', () => {
  expect(parse('name;email;phone\nJosé;j@x.com;0612')).toMatchObject([{ name: 'José', email: 'j@x.com', phone: '0612' }]);
  expect(parse('name\temail\nBo\tb@x.com')).toMatchObject([{ name: 'Bo', email: 'b@x.com' }]);
  expect(parse('\ufeffName,Notes,Phone\r\n"Doe, Jane","likes ""red""\nand blue",123\r\n\r\n')).toMatchObject([{ name: 'Doe, Jane', notes: 'likes "red"\nand blue', phone: '123' }]);
  expect(parse('name,notes\nBo,6" bar')).toMatchObject([{ notes: '6" bar' }]);
});
it('knows the usual column names', () => {
  expect(parse('First Name,Last Name,E-mail,Phone Number,Date of Birth\nBo,Li,b@x.com,12,1990-03-04')).toMatchObject([{ name: 'Bo Li', email: 'b@x.com', phone: '12', dob: '1990-03-04' }]);
  expect(parse('Nom;Prénom;Téléphone;Date de naissance\nDupont;Anne;06;25/12/1980')).toMatchObject([{ name: 'Anne Dupont', phone: '06', dob: '1980-12-25' }]);
  expect(parse('Name;Vorname\nMeier;Uwe')[0].name).toBe('Uwe Meier');
  expect(parse('Nome,Cognome\nAda,Rossi')[0].name).toBe('Ada Rossi');
  expect(parse('ชื่อ,นามสกุล,เบอร์โทร,วันเกิด\nสมชาย,ใจดี,081,31/01/2533')).toMatchObject([{ name: 'สมชาย ใจดี', phone: '081', dob: '1990-01-31' }]);
});
it('never guesses a birth date', () => {
  expect(parse('name,dob\nA,03/04/1990')[0]).toMatchObject({ dob: '', notes: 'Date of birth in the list: 03/04/1990' });
  expect(parse('name,dob\nA,03/04/1990\nB,25/12/1980').map((r) => r.dob)).toEqual(['1990-04-03', '1980-12-25']);
  expect(parse('name,dob\nA,03/04/1990\nB,12/25/1980').map((r) => r.dob)).toEqual(['1990-03-04', '1980-12-25']);
  expect(parse('name,dob\nA,2099-01-01\nB,31/02/1990').map((r) => r.dob)).toEqual(['', '']);
});
it('leaves a stock list as it was', () => {
  expect(parse('name,sku,quantity,unit_cost\nInk,I-1,5,2.50')).toEqual([{ name: 'Ink', sku: 'I-1', quantity: '5', unit_cost: '2.50' }]);
});
