import { writeFile } from 'node:fs/promises'

const label = (text, control) => `<label>${text} ${control}</label>\n`
const input = (name, extra = '') => `<input name="${name}" ${extra}>`

const personal = [
  'Full name *|full_name|required',
  'ಹೆಸರು (Kannada) *|name_kn|required',
  'Date of birth *|dateOfBirth|type="date" required',
  'Email|email|type="email"',
  'Phone|phone|type="tel"',
  'Alternate phone|alt_phone|type="tel"',
  'Gender|gender|',
  'Marital status|marital|',
  'Nationality|nationality|',
  'Religion|religion|',
  'Mother tongue|mother_tongue|',
  'Aadhaar number *|aadhaar|inputmode="numeric" required',
].map((entry) => {
  const [text, name, extra] = entry.split('|')
  if (name === 'gender') {
    return label(text, `<select name="gender"><option value="">Select...</option><option value="f">Female</option><option value="m">Male</option></select>`)
  }
  return label(text, input(name, extra))
}).join('')

const parent = [
  ["Father's name *", 'father_name', 'required'],
  ["Mother's name *", 'mother_name', 'required'],
  ['Guardian name', 'guardian_name', ''],
  ['Guardian phone', 'guardian_phone', 'type="tel"'],
  ['Guardian occupation', 'guardian_occupation', ''],
  ['Annual income', 'annual_income', 'type="number"'],
].map(([text, name, extra]) => label(text, input(name, extra))).join('')

function address(prefix, title) {
  const fields = [
    ['Street', 'street'], ['City', 'city'], ['State', 'state'],
    ['PIN code', 'pin'], ['District', 'district'], ['Country', 'country'],
  ].map(([text, part]) => label(`${text} *`, input(`${prefix}[${part}]`, 'required'))).join('')
  return `<fieldset><legend>${title}</legend>${fields}</fieldset>\n`
}

const educationRows = Array.from({ length: 8 }, (_, index) => {
  const number = index + 1
  return `<tr>
    <td><input aria-label="Qualification ${number}"></td>
    <td><input aria-label="Board ${number}"></td>
    <td><input type="number" aria-label="Year ${number}"></td>
    <td><input aria-label="Percentage ${number}"></td>
  </tr>`
}).join('\n')

const categories = ['General', 'OBC', 'SC', 'ST', 'EWS', 'Other']
  .map((name) => label(`<input type="radio" name="category" value="${name.toLowerCase()}"> ${name}`, ''))
  .join('')
const reservations = ['Physically handicapped', 'Ex-serviceman']
  .map((name) => label(`<input type="checkbox" name="reservation" aria-label="${name}"> ${name}`, ''))
  .join('')

const documents = ['Identity proof', 'Address proof', 'Photo', 'Signature']
  .map((name) => label(`${name} *`, `<input type="file" name="${name.toLowerCase().replace(/\s+/g, '_')}" required>`))
  .join('')

const declaration = `
<label><input type="checkbox" name="declaration"> I declare the information is correct</label>
<label>Place <input name="place"></label>
<label>Date <input type="date" name="signed_date"></label>
<label>Verify OTP <input name="otp" autocomplete="one-time-code" inputmode="numeric"></label>
`

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Government application — Sathi AI test</title>
<style>
body{font-family:system-ui,sans-serif;max-width:960px;margin:24px auto;color:#1f2937}
fieldset{margin:14px 0;padding:14px;border:1px solid #e5e7eb;border-radius:10px}
legend{font-weight:700;color:#0d9488}
label{display:inline-block;min-width:210px;margin:6px 10px 6px 0}
.help-text{display:block;font-size:12px;color:#6b7280}
table{border-collapse:collapse;width:100%;margin-top:8px}
th,td{border:1px solid #e5e7eb;padding:5px;text-align:left}
</style>
</head>
<body>
<h1>Application form</h1>
<form id="application">
  <fieldset><legend>Personal Information</legend>${personal}
    <small class="help-text">Enter names exactly as they appear on your identity document.</small>
  </fieldset>
  <fieldset><legend>Parent / Guardian Details</legend>${parent}</fieldset>
  <fieldset><legend>Address</legend>${address('permanent', 'Permanent')}${address('communication', 'Communication')}</fieldset>
  <fieldset><legend>Education</legend>
    <table><thead><tr><th>Qualification</th><th>Board</th><th>Year</th><th>Percentage</th></tr></thead>
    <tbody>${educationRows}</tbody></table>
  </fieldset>
  <fieldset><legend>Category and Reservation</legend>${categories}${reservations}</fieldset>
  <fieldset><legend>Documents</legend>${documents}</fieldset>
  <fieldset><legend>Declaration</legend>${declaration}</fieldset>
</form>
</body>
</html>
`

await writeFile(new URL('../test-pages/government.html', import.meta.url), html, 'utf8')
console.log('wrote test-pages/government.html')
