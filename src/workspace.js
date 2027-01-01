import { schema, blank, keys } from './data.js';
const storage = chrome.storage.local;
export const serial = (fn) => navigator.locks.request('resume-pilot-library', fn);
export const catalog = keys
  .filter((k) => !['custom', 'variants'].includes(k))
  .flatMap((k) =>
    schema[k].fields
      .filter(([key]) => !['idType', 'idNumber'].includes(key))
      .map(([key, label, , aliases]) => ({
        field: k + '.' + key,
        title: schema[k].title + ' · ' + label,
        aliases: aliases.split(' ').filter(Boolean),
      }))
  );
export async function getRules() {
  return (await storage.get('rules')).rules || [];
}
export function validRule(r) {
  return (
    r &&
    typeof r.label === 'string' &&
    /^[\p{L}][\p{L}\s（）()/*·_-]{0,31}$/u.test(r.label) &&
    !/密码|验证码|身份证|证件|银行卡|护照|家属|亲属|联系人|推荐人|证明人|主管|同事|紧急|captcha|password|idnumber|idcard|otp/i.test(
      r.label
    ) &&
    (r.host === '*' || /^[a-z0-9.-]+$/i.test(r.host)) &&
    catalog.some((x) => x.field === r.field) &&
    r.section === r.field.split('.')[0]
  );
}
export function putRule(rule, previous) {
  if (!validRule(rule)) throw Error('请使用普通字段名称，不能记忆证件、验证或第三方信息。');
  return serial(async () => {
    let rules = await getRules();
    const same = (r) =>
      r.section === rule.section &&
      r.label.toLowerCase() === rule.label.toLowerCase() &&
      r.host === rule.host;
    rules = rules.filter((r) => r.id !== previous && !same(r));
    await storage.set({ rules: [{ ...rule, id: crypto.randomUUID() }, ...rules] });
  });
}
export function removeRule(id) {
  return serial(async () => storage.set({ rules: (await getRules()).filter((r) => r.id !== id) }));
}
