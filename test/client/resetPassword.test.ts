import { expect, test } from 'vitest';
import { buildResetSql, temporaryPassword } from '../../scripts/reset-password.mjs';
import { hashPassword, verifyPassword } from '../../worker/password.ts';

test("le SQL vise le bon compte, ferme ses sessions et lève le blocage d'essais", () => {
  const sql = buildResetSql('  Papa@Exemple.fr ', 'pbkdf2$1$a$b');
  expect(sql).toContain("UPDATE users SET password_hash = 'pbkdf2$1$a$b' WHERE email = 'papa@exemple.fr'");
  expect(sql).toMatch(/DELETE FROM sessions WHERE user_id = \(SELECT id FROM users WHERE email = 'papa@exemple.fr'\)/);
  expect(sql).toMatch(/DELETE FROM login_attempts WHERE .*papa@exemple\.fr/);
});

test("une apostrophe dans l'e-mail ne casse pas la requête", () => {
  expect(buildResetSql("o'neil@exemple.fr", 'h')).toContain("email = 'o''neil@exemple.fr'");
  expect(buildResetSql("x'; DROP TABLE users; --@a.fr", 'h')).toContain("'x''; drop table users; --@a.fr'");
});

test('le mot de passe provisoire est lisible, différent à chaque fois et accepté par le site', async () => {
  const password = temporaryPassword();
  expect(password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  expect(password).not.toMatch(/[lo01i]/);
  expect(temporaryPassword()).not.toBe(password);
  expect(await verifyPassword(password, await hashPassword(password))).toBe(true);
});
