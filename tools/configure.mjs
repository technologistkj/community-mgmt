// Writes build/firestore.rules and build/Code.gs from the templates, with this community's own settings put in.
// The settings live in settings.local.json, which is never committed.
import fs from 'node:fs';
export const settings = (file = 'settings.local.json') => {
  if (!fs.existsSync(file)) throw new Error(`Copy settings.example.json to ${file} and fill it in.`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
};
export function configure(s, dir = 'build') {
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+$/.test(s.adminEmail)) throw new Error('adminEmail must be a lower-case email address');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ['firestore.rules', 'mailer/Code.gs']) {
    const out = fs.readFileSync(f, 'utf8').replaceAll('{{ADMIN_EMAIL}}', s.adminEmail).replaceAll('{{PROJECT}}', s.project).replaceAll('{{SITE}}', s.site);
    if (out.includes('{{')) throw new Error(`${f} has a setting that was not filled in`);
    fs.writeFileSync(`${dir}/${f.split('/').pop()}`, out);
  }
}
