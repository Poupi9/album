// Donne un mot de passe provisoire à quelqu'un qui a oublié le sien.
//
//   npm run reset-password -- papa@exemple.fr            (base locale)
//   npm run reset-password -- papa@exemple.fr --remote   (le vrai site)
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const quote = (text) => `'${text.replaceAll("'", "''")}'`;

/** @param {string} email @param {string} hash */
export function buildResetSql(email, hash) {
  const address = quote(email.trim().toLowerCase());
  const key = quote(`login:${email.trim().toLowerCase()}`);
  return [
    `UPDATE users SET password_hash = ${quote(hash)} WHERE email = ${address} RETURNING name;`,
    `DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ${address});`,
    `DELETE FROM login_attempts WHERE key = ${key};`,
  ].join('\n');
}

/** Sans les caractères que l'on confond en les recopiant : l, o, 0, 1, i. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

export function temporaryPassword() {
  const group = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return [group(), group(), group()].join('-');
}

async function main() {
  const args = process.argv.slice(2);
  const email = args.find((arg) => !arg.startsWith('--'));
  if (!email?.includes('@')) {
    console.error('Indique une adresse : npm run reset-password -- papa@exemple.fr [--remote]');
    process.exit(1);
  }
  const { hashPassword } = await import('../worker/password.ts');
  const password = temporaryPassword();
  const where = args.includes('--remote') ? '--remote' : '--local';
  const { status, stdout, stderr } = spawnSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', where, '--json', '--command', buildResetSql(email, await hashPassword(password))],
    { encoding: 'utf8' },
  );
  if (status !== 0) {
    console.error(stderr || stdout);
    process.exit(1);
  }
  const name = JSON.parse(stdout)[0]?.results?.[0]?.name;
  if (!name) {
    console.error(`Aucun compte avec l'adresse ${email}. Rien n'a été changé.`);
    process.exit(1);
  }
  console.log(`Nouveau mot de passe pour ${name} : ${password}`);
  console.log('Ses appareils sont déconnectés. Transmets-lui ce mot de passe de vive voix ou par message privé.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
