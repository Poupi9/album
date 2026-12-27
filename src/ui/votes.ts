import { Heart, Minus, ThumbsDown } from 'lucide-react';

/** Dans le sens du glissement : à gauche non, à droite oui. */
export const CHOICES = [
  { value: -1, label: "Je n'aime pas", icon: ThumbsDown, key: '←' },
  { value: 0, label: 'Neutre', icon: Minus, key: '↓' },
  { value: 1, label: "J'aime", icon: Heart, key: '→' },
] as const;
