import { schema, blank, keys } from './data.js';
const storage = chrome.storage.local;
export function recoverLegacy() {
  return serial(async () => {
    const { migrationBackup } = await storage.get('migrationBackup');
    if (!migrationBackup) throw Error('未找到旧版快照');
    const lib = await library();
    lib.items.push({
      id: crypto.randomUUID(),
      title: '升级前的简历 ' + lib.items.length,
      own: [...sharedNames],
      data: migrationBackup,
    });
    await storage.set(pack(lib));
  });
}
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
export const sharedFields = [
  ['name', '姓名'],
  ['gender', '性别'],
  ['birth', '出生日期'],
  ['phone', '手机'],
  ['email', '邮箱'],
  ['city', '现居城市'],
  ['nationality', '国籍'],
  ['ethnicity', '民族'],
  ['marital', '婚姻状况'],
  ['politics', '政治面貌'],
  ['origin', '籍贯'],
  ['birthPlace', '出生地'],
  ['sourceCity', '生源地'],
  ['hukou', '户籍'],
  ['address', '通信地址'],
  ['height', '身高'],
  ['weight', '体重'],
  ['documents', '证件类型及号码'],
  ['education', '教育经历'],
];
const sharedNames = sharedFields.map(([k]) => k);
function copyField(target, source, key) {
  if (key === 'education') target.education = structuredClone(source.education);
  else
    for (const k of key === 'documents' ? ['idType', 'idNumber'] : [key]) {
      if (Object.hasOwn(source.base, k)) target.base[k] = source.base[k];
      else delete target.base[k];
    }
}
export async function library() {
  const {
    library: state,
    resume,
    beforeLastImport,
  } = await storage.get(['library', 'resume', 'beforeLastImport']);
  const lib = state || {
    active: 'main',
    preferred: 'main',
    items: [{ id: 'main', title: '通用简历', own: [] }],
    shared: blank(),
  };
  const current = lib.items.find((x) => x.id === lib.active);
  current.data = { ...blank(), ...resume };
  current.before = beforeLastImport || null;
  for (const key of sharedNames) if (!current.own.includes(key)) copyField(lib.shared, current.data, key);
  return lib;
}
export const active = (lib) => lib.items.find((x) => x.id === lib.active);
function pack(lib) {
  const current = active(lib),
    resume = current.data,
    beforeLastImport = current.before || null;
  delete current.data;
  delete current.before;
  return { library: lib, resume, beforeLastImport };
}
const backupKeys = ['library', 'resume', 'beforeLastImport', 'rules', 'jobs'];
export const archive = async () => ({
  format: 'ResumePilot/1',
  time: new Date().toISOString(),
  values: { resume: blank(), ...(await storage.get(backupKeys)) },
});
export async function saveEditor(id, snapshot, current, imported) {
  const lib = await library(),
    item = active(lib);
  if (id !== item.id || JSON.stringify(current) !== JSON.stringify(item.data)) throw Error('conflict');
  const patch = {};
  if (imported) item.before = current;
  if (!lib.migrated && Object.keys(current.base).length) patch.migrationBackup = current;
  lib.migrated = true;
  item.data = snapshot;
  for (const k of sharedNames)
    if (!item.own.includes(k)) {
      copyField(lib.shared, snapshot, k);
      for (const other of lib.items)
        if (other !== item && !other.own.includes(k)) copyField(other.data, snapshot, k);
    }
  await storage.set({ ...pack(lib), ...patch });
}
export function editLibrary(action, id, params = {}) {
  return serial(async () => {
    const lib = await library(),
      selected = lib.items.find((x) => x.id === id);
    if (!selected) throw Error('简历已变化，请刷新');
    const title = params.title?.trim();
    if (
      ['new', 'copy', 'rename'].includes(action) &&
      (!title || title.length > 48 || lib.items.some((x) => x.title === title))
    )
      throw Error('请输入不重复的简历名称，最长 48 字');
    const patch = {};
    if (!lib.migrated) {
      patch.migrationBackup = active(lib).data;
      lib.migrated = true;
    }
    if (action === 'new' || action === 'copy') {
      const copy = action === 'copy';
      const item = {
        id: crypto.randomUUID(),
        title,
        own: copy ? [...selected.own] : [],
        data: copy ? structuredClone(selected.data) : structuredClone(lib.shared),
      };
      lib.items.push(item);
      lib.active = item.id;
    } else if (action === 'switch') lib.active = id;
    else if (action === 'default') lib.preferred = id;
    else if (action === 'rename') selected.title = title;
    else if (action === 'remove') {
      if (lib.items.length === 1) throw Error('请至少保留一份简历');
      patch.snapshot = await archive();
      lib.items = lib.items.filter((x) => x !== selected);
      if (lib.preferred === id) lib.preferred = lib.items[0].id;
      if (lib.active === id) lib.active = lib.preferred;
    } else if (action === 'override') {
      patch.snapshot = await archive();
      selected.own = sharedNames.filter((k) => params.own.includes(k));
      for (const k of sharedNames) if (!selected.own.includes(k)) copyField(selected.data, lib.shared, k);
    } else throw Error('未知操作');
    await storage.set({ ...pack(lib), ...patch });
  });
}
export async function restoreBackup(file) {
  return serial(async () => {
    const v = file?.values;
    const text = (x) => typeof x === 'string';
    const record = (x) =>
      x &&
      typeof x === 'object' &&
      !Array.isArray(x) &&
      Object.values(x).every((y) => text(y) || typeof y === 'boolean');
    const valid = (r) =>
      record(r?.base) &&
      keys.slice(1).every((k) => Array.isArray(r[k]) && r[k].every(record)) &&
      (!r.photo || /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(r.photo));
    const lib = v?.library;
    if (
      file?.format !== 'ResumePilot/1' ||
      !v ||
      !valid(v.resume) ||
      (v.beforeLastImport && !valid(v.beforeLastImport)) ||
      (v.rules && !v.rules.every((r) => validRule(r) && text(r.id))) ||
      (v.jobs &&
        !v.jobs.every(
          (j) => record(j) && text(j.id) && text(j.company) && text(j.role) && text(j.url) && text(j.status)
        )) ||
      (lib &&
        (!Array.isArray(lib.items) ||
          !valid(lib.shared) ||
          !active(lib) ||
          !lib.items.some((x) => x.id === lib.preferred) ||
          new Set(lib.items.map((x) => x.id)).size !== lib.items.length ||
          !lib.items.every(
            (x) =>
              text(x.id) &&
              text(x.title) &&
              Array.isArray(x.own) &&
              x.own.every((k) => sharedNames.includes(k)) &&
              (x.id === lib.active || valid(x.data)) &&
              (!x.before || valid(x.before))
          )))
    )
      throw Error('备份内容不完整或格式不兼容');
    const patch = { snapshot: await archive() };
    for (const k of backupKeys) patch[k] = v[k] ?? (['rules', 'jobs'].includes(k) ? [] : null);
    await storage.set(patch);
  });
}
export const stages = [
  '收藏',
  '待投递',
  '填写中',
  '已投递',
  '简历筛选',
  '笔试',
  '一面',
  '二面',
  '终面',
  'Offer',
  '未通过',
  '已放弃',
];
export const jobs = async () => (await storage.get('jobs')).jobs || [];
export function today() {
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function saveJob(info, mode = 'edit') {
  return serial(async () => {
    const all = await jobs();
    const found = all.find((j) => j.id === info.id);
    if (mode === 'remove') {
      await storage.set({ jobs: all.filter((x) => x.id !== info.id) });
      return;
    }
    if (info.id && !found) throw Error('记录已变化，请刷新');
    if (info.url && !/^https?:\/\/[^/\s]+/i.test(info.url)) throw Error('链接需以 https:// 或 http:// 开头');
    const same = all.find(
      (j) =>
        j !== found &&
        ((info.url && j.url === info.url && j.role === info.role) ||
          (info.company &&
            info.role &&
            j.company === info.company &&
            j.role === info.role &&
            !['待核对', '未识别'].includes(info.role)))
    );
    if (same && mode !== 'force') {
      if (mode === 'auto' && ['填写中', '收藏', '待投递'].includes(same.status)) {
        Object.assign(same, { profile: info.profile, status: '填写中', updated: today() });
        await storage.set({ jobs: all });
      }
      return { job: same, duplicate: true };
    }
    const job = {
      ...found,
      ...info,
      id: info.id || crypto.randomUUID(),
      updated: today(),
      created: found?.created || today(),
    };
    if (job.status === '已投递' && !job.applied) job.applied = today();
    await storage.set({ jobs: [job, ...all.filter((x) => x !== found)] });
    return { job };
  });
}
