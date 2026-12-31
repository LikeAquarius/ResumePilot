// 字段定义依次为数据键、显示名称、控件类型、可匹配的其他名称。
const start = [
  'start',
  '开始时间',
  'month',
  '入学时间 开始日期 起始时间 入职日期 入职时间 startDate startMonth fromDate',
];
const end = [
  'end',
  '结束时间',
  'month',
  '毕业时间 毕业日期 结束日期 离职时间 离职日期 endDate endMonth toDate',
];
const role = ['role', '担任角色', 'text', '项目角色 角色 项目职位 projectRole role'];
const tasks = [
  'tasks',
  '主要职责',
  'area',
  '个人职责 项目职责 工作职责 职责描述 职责 工作内容 responsibilities',
];
export const schema = {
  base: {
    title: '基本信息',
    hint: '填写常用资料，留空的项目会自动跳过。',
    fields: [
      [
        'name',
        '姓名',
        'text',
        '真实姓名 中文姓名 本人姓名 姓名中文 应聘者姓名 name fullName realName userName chineseName',
      ],
      ['gender', '性别', 'text', 'gender sex'],
      [
        'phone',
        '手机号码',
        'tel',
        '手机 电话 手机号 联系电话 联系手机 移动电话 联系方式 mobile phone tel telephone phoneNumber mobilePhone',
      ],
      ['email', '电子邮箱', 'email', '邮箱 常用邮箱 邮箱地址 电子邮件 电子邮件地址 email emailAddress'],
      ['birth', '出生日期', 'date', '生日 出生年月 出生时间 birthDate birthday dateOfBirth'],
      ['city', '现居城市', 'text', '现居地 所在城市 居住城市 当前所在城市 city'],
      [
        'target',
        '求职意向',
        'text',
        '期望职位 意向岗位 意向职位 期望岗位 应聘岗位 应聘职位 jobTitle desiredPosition',
      ],
      ['location', '期望城市', 'text', '期望工作城市 期望工作地点 意向城市 工作地点 desiredCity'],
      ['salary', '期望薪资', 'text', '期望月薪 期望薪酬 薪资要求 expectedSalary'],
      ['website', '个人主页', 'url', '个人网站 主页 website homepage'],
      ['skills', '专业技能', 'area', '技能 技能特长 技能描述 专业特长 擅长技能 技术栈 skills'],
      [
        'intro',
        '自我评价',
        'area',
        '个人评价 个人简介 个人介绍 自我介绍 自我描述 个人优势 summary aboutMe selfEvaluation',
      ],
    ],
  },
  education: {
    title: '教育经历',
    match: '教育经历|教育背景|学历信息|学习经历|education',
    fields: [
      [
        'school',
        '学校名称',
        'text',
        '毕业院校 院校名称 学校 就读学校 就读院校 大学名称 school schoolName university college',
      ],
      ['major', '专业名称', 'text', '专业 所学专业 major majorName'],
      ['degree', '学历', 'text', '最高学历 学历层次 educationLevel qualification'],
      ['diploma', '学位', 'text', '最高学位 degree'],
      start,
      end,
      ['detail', '在校经历', 'area', '在校表现 校园经历 在校描述 educationDescription'],
    ],
  },
  work: {
    title: '工作经历',
    match: '工作经历|工作经验|任职经历|工作信息|work experience|employment',
    fields: [
      [
        'company',
        '公司名称',
        'text',
        '公司 工作单位 单位名称 企业名称 任职公司 company employer companyName',
      ],
      ['job', '职位名称', 'text', '岗位 职位 岗位名称 职务 担任职位 position jobName jobTitle'],
      start,
      end,
      tasks,
      ['results', '工作业绩', 'area', '主要业绩 工作成果 achievements'],
    ],
  },
  intern: {
    title: '实习经历',
    match: '实习经历|实习经验|实习信息|internship',
    fields: [
      [
        'company',
        '实习单位',
        'text',
        '实习公司 公司名称 公司 企业名称 工作单位 单位名称 company employer companyName',
      ],
      ['job', '实习岗位', 'text', '实习职位 岗位 职位 职位名称 岗位名称 担任职位 position jobTitle'],
      start,
      end,
      ['tasks', '实习内容', 'area', '实习职责 工作内容 工作职责 主要职责 职责描述 responsibilities'],
    ],
  },
  project: {
    title: '项目经历',
    match: '项目经历|项目经验|项目信息|项目实践|projects?',
    fields: [
      ['name', '项目名称', 'text', '项目名 项目标题 projectName projectTitle'],
      role,
      start,
      end,
      ['detail', '项目描述', 'area', '项目简介 项目介绍 项目内容 项目概述 projectDescription'],
      tasks,
      ['results', '项目成果', 'area', '项目业绩 取得成果 projectResults'],
    ],
  },
  award: {
    title: '获奖经历',
    match: '获奖|荣誉|awards?',
    fields: [
      ['name', '奖项名称', 'text', '获奖名称 奖励名称 荣誉名称 awardName'],
      ['date', '获奖时间', 'month', '获奖日期 颁奖时间 awardDate'],
      ['detail', '奖项描述', 'area', '获奖描述 奖项说明 awardDescription'],
    ],
  },
  cert: {
    title: '资格证书',
    match: '证书|证照|certifications?',
    fields: [
      ['name', '证书名称', 'text', '证书名 资格证书名称 certificateName'],
      ['date', '取得时间', 'month', '发证日期 获取时间 获证日期 certificateDate'],
      ['issuer', '颁发机构', 'text', '发证机构 发证单位 issuer'],
    ],
  },
  custom: {
    title: '自定义字段',
    hint: '可为作品集、语言成绩等资料设置多个匹配名称。',
    fields: [
      ['name', '字段名称', 'text', ''],
      ['aliases', '匹配别名', 'text', ''],
      ['value', '填写内容', 'area', ''],
    ],
  },
};
export const keys = Object.keys(schema);
export function blank() {
  return Object.fromEntries(keys.map((k) => [k, k === 'base' ? {} : []]));
}
export async function read() {
  const { resume } = await chrome.storage.local.get('resume');
  return resume || blank();
}
export function compile(data) {
  const entries = [],
    groups = {};
  for (const k of keys) {
    const s = schema[k];
    const rows = k === 'base' ? [data.base] : data[k].filter((row) => row.enabled !== false);
    if (s.match) groups[k] = { title: s.title, match: s.match, count: rows.length };
    rows.forEach((row, i) => {
      for (const [key, label, , aliases] of s.fields) {
        const custom = k === 'custom';
        if (custom && key !== 'value') continue;
        const title = custom ? row.name : label;
        if (!title) continue;
        const names = [
          title,
          ...(custom ? (row.aliases || '').split(/[,，、;；\n]/) : aliases.split(' ')),
        ].filter(Boolean);
        const value = (row[key] || '').trim();
        entries.push({
          id: [k, i, key].join('.'),
          k,
          i,
          key,
          names,
          value,
          title: (s.match ? s.title + ' ' + (i + 1) + ' · ' : '') + title,
        });
      }
    });
  }
  return { groups, entries };
}
