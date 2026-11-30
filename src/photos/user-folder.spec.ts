import { userFolder } from './photos.service.js';

describe('userFolder', () => {
  const id = '5d44d244-0148-4a8b-b736-3f71c857fe15';

  it('appends a readable name to the id', () => {
    expect(userFolder(id, 'Amara')).toBe(`${id}-amara`);
  });

  it('makes any name safe for a storage key', () => {
    expect(userFolder(id, 'Adé  O’Neil-Okafor!')).toBe(
      `${id}-ade-o-neil-okafor`,
    );
    expect(userFolder(id, 'A'.repeat(50))).toBe(`${id}-${'a'.repeat(30)}`);
  });

  it('falls back to the id alone when nothing readable is left', () => {
    expect(userFolder(id, null)).toBe(id);
    expect(userFolder(id, '🙂🙂')).toBe(id);
  });
});
