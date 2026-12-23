/** Vrai sur l'ordinateur de développement ou son réseau local, jamais sur un nom de domaine. */
export const isLocalHost = (hostname: string): boolean =>
  /^(localhost|[\d.]+|\[.*\]|.+\.(localhost|test|local))$/.test(hostname);
