const enc = new TextEncoder(),
  dec = new TextDecoder();
const base64 = (bytes) => {
  let str = '';
  for (let i = 0; i < bytes.length; i += 8192) str += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(str);
};
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function key(password, salt) {
  const secret = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
export async function encode(data, password) {
  if (!password) return JSON.stringify(data);
  if (password.length < 8) throw Error('备份密码至少需要 8 个字符');
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await key(password, salt),
    enc.encode(JSON.stringify(data))
  );
  return JSON.stringify({
    encrypted: 1,
    salt: base64(salt),
    iv: base64(iv),
    data: base64(new Uint8Array(result)),
  });
}
export async function decode(file, password) {
  if (file.size > 16 * 1024 * 1024) throw Error('备份文件过大');
  try {
    const v = JSON.parse(await file.text());
    if (v.encrypted !== 1) return v;
    return JSON.parse(
      dec.decode(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: bytes(v.iv) },
          await key(password, bytes(v.salt)),
          bytes(v.data)
        )
      )
    );
  } catch {
    throw Error('密码错误或文件已损坏');
  }
}
export function download(name, data, type = 'application/json') {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
