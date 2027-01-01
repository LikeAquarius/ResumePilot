// 字段定义依次为数据键、显示名称、控件类型、可匹配的其他名称。
const start = ['start', '开始时间', 'month', '开始日期 起始时间 startDate startMonth fromDate'];
const end = ['end', '结束时间', 'month', '结束日期 endDate endMonth toDate'];
const role = ['role', '担任角色', 'text', '项目角色 角色 项目职位 projectRole role'];
const tasks = [
  'tasks',
  '主要职责',
  'area',
  '个人职责 项目职责 工作职责 职责描述 职责 工作内容 responsibilities',
];
// 严格匹配与单次授权是两个独立条件。普通资料仍需明确匹配网页标签。
const exactKeys = new Set([
  'ethnicity',
  'marital',
  'politics',
  'origin',
  'hukou',
  'address',
  'idType',
  'height',
  'weight',
]);
export const privateKeys = new Set(['idNumber']);
const otherDocuments = new Set([
  '护照',
  '港澳居民来往内地通行证',
  '台湾居民来往大陆通行证',
  '港澳居民居住证',
  '台湾居民居住证',
  '军官证',
]);
export function needsIdConsent(base) {
  // 旧简历可能缺少类型，也可能刚改了类型但尚未更换号码。
  const number = (base.idNumber || '').normalize('NFKC').replace(/[\s-]/g, '');
  return !otherDocuments.has(base.idType?.trim()) || /^(?:\d{15}|\d{17}[\dXx])$/.test(number);
}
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
      [
        'city',
        '现居城市',
        'text',
        '目前所在地 当前居住地 现居地址 现居地 现居住地 所在城市 居住城市 当前所在城市 city',
      ],
      ['nationality', '国籍 / 地区', 'text', '国籍 国籍地区 国家或地区 nationality'],
      ['ethnicity', '民族', 'text', '民族类别 ethnicity ethnicGroup'],
      ['marital', '婚姻状况', 'text', '婚姻状态 婚否 maritalStatus'],
      ['politics', '政治面貌', 'text', '政治身份 政治情况 政治面目 politicalStatus'],
      ['origin', '籍贯', 'text', '祖籍 原籍 籍贯所在地 nativePlace'],
      [
        'hukou',
        '户口所在地',
        'text',
        '户口登记地 家庭户口登记区域 户口登记地址 户籍 户籍所在地 户籍地 户口地址 户口地 registeredResidence hukou',
      ],
      ['birthPlace', '出生地', 'text', '出生地点 出生地区 birthplace'],
      ['sourceCity', '生源地', 'text', '生源所在地 生源地区'],
      ['address', '通信地址', 'text', '通讯地址 联系地址 邮寄地址 mailingAddress'],
      ['idType', '证件类型', 'text', '证件类别 证件种类 身份证件类型 idType documentType'],
      [
        'idNumber',
        '证件号码',
        'text',
        '证件号 身份证号 身份证号码 居民身份证号码 身份证件号 身份证件号码 idCardNo idNumber idCardNumber documentNumber',
      ],
      ['height', '身高 (cm)', 'text', '身高 身高厘米 height'],
      ['weight', '体重 (kg)', 'text', '体重 体重千克 weight'],
      ['workYears', '工作年限', 'text', '参加工作年限 工作经验年限 工龄 yearsOfExperience'],
      [
        'target',
        '求职意向',
        'text',
        '求职方向 期望职位 意向岗位 意向职位 期望岗位 应聘岗位 应聘职位 jobTitle desiredPosition',
      ],
      ['location', '期望城市', 'text', '期望工作城市 期望工作地点 意向城市 工作地点 desiredCity'],
      ['salary', '期望薪资', 'text', '期望月薪 薪酬要求 期望薪酬 薪资要求 expectedSalary'],
      ['availability', '到岗时间', 'text', '可到岗时间 最早到岗时间 availableDate'],
      ['internDuration', '可实习时长', 'text', '实习时长 可实习时间 internDuration'],
      ['dispatch', '是否接受外派', 'text', '是否愿意外派 接受外派'],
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
      ['major', '专业名称', 'text', '专业 所学专业 主修专业 major majorName'],
      ['college', '学院名称', 'text', '所在学院 学院 院系名称 院系 faculty department'],
      ['degree', '学历', 'text', '最高学历 学历层次 educationLevel qualification'],
      ['diploma', '学位', 'text', '最高学位 degree'],
      ['studyMode', '学习形式', 'text', '学习方式 教育形式'],
      ['duration', '学制', 'text', '学制年限'],
      ['rank', '专业排名', 'text', '成绩排名 班级专业排名 majorRank'],
      ['gpa', '平均绩点', 'text', '绩点 平均学分绩点 GPA'],
      ['english', '英语等级', 'text', '英语水平 英语能力 englishLevel'],
      ['courses', '主修课程', 'area', '主要课程 核心课程 courses'],
      ['start', '入学时间', 'month', start[3] + ' 开始时间 入学日期'],
      ['end', '毕业时间', 'month', end[3] + ' 结束时间 预计毕业时间 预计毕业日期 毕业日期 graduationDate'],
      ['graduationDay', '毕业具体日期', 'date', '毕业日期精确到日'],
      ['detail', '在校经历', 'area', '在校表现 校园经历 在校描述 educationDescription'],
    ],
  },
  work: {
    title: '工作经历',
    match: '工作经历|工作经验|工作信息|work experience|employment',
    fields: [
      [
        'company',
        '公司名称',
        'text',
        '公司 工作单位 单位名称 企业名称 任职公司 company employer companyName',
      ],
      ['job', '职位名称', 'text', '岗位 职位 岗位名称 职务 担任职位 position jobName jobTitle'],
      ['start', '入职时间', 'month', start[3] + ' 开始时间 入职日期'],
      ['end', '离职时间', 'month', end[3] + ' 结束时间 离职日期'],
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
        '实习公司 实习企业 实习机构 公司名称 公司 企业名称 工作单位 单位名称 company employer companyName',
      ],
      ['job', '实习岗位', 'text', '实习职位 岗位 职位 职位名称 岗位名称 担任职位 position jobTitle'],
      ['start', '开始时间', 'month', start[3] + ' 实习开始时间 入职时间 入职日期'],
      ['end', '结束时间', 'month', end[3] + ' 实习结束时间 离职时间 离职日期'],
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
  campus: {
    title: '校内任职',
    match: '任职经历|校园任职|校内任职|学生工作|社团经历',
    fields: [
      ['position', '任职名称', 'text', '校内职务 担任职务 职务 职位'],
      ['period', '任职时间', 'text', '任职期间 任职起止时间'],
      start,
      end,
      tasks,
    ],
  },
  award: {
    title: '获奖经历',
    match: '获奖|荣誉|awards?',
    fields: [
      ['name', '奖项名称', 'text', '获奖名称 奖励名称 荣誉名称 awardName'],
      ['level', '获奖等级', 'text', '奖项等级 奖项级别 获奖级别 奖励等级 awardLevel'],
      ['date', '获奖时间', 'month', '获奖日期 颁奖时间 awardDate'],
      ['detail', '奖项描述', 'area', '获奖项目 获奖作品 获奖描述 奖项说明 awardDescription'],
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
  variants: {
    title: '自评版本',
    hint: '选择适合本次投递的版本，复制到基本信息中的自我评价后保存。各版本独立保留。',
    fields: [
      ['direction', '适用方向', 'text', ''],
      ['text', '自评内容', 'area', ''],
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
export function conflictingPeriod(row) {
  return row.period?.includes('至今') && (row.period.match(/\d{4}年/g) || []).length > 1;
}
export function blank() {
  return Object.fromEntries(keys.map((k) => [k, k === 'base' ? {} : []]));
}
export async function read() {
  const { resume } = await chrome.storage.local.get('resume');
  return { ...blank(), ...resume };
}
export function compile(data, includePrivate = false) {
  const entries = [],
    groups = {};
  for (const k of keys) {
    if (k === 'variants') continue;
    const s = schema[k];
    const rows = k === 'base' ? [data.base] : (data[k] || []).filter((row) => row.enabled !== false);
    if (s.match) groups[k] = { title: s.title, match: s.match, count: rows.length, primary: s.fields[0][0] };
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
        const documentNumber = k === 'base' && privateKeys.has(key);
        const sensitive = documentNumber && needsIdConsent(row);
        const locked = sensitive && !!row.idNumber?.trim() && !includePrivate;
        const pending =
          (k === 'base' && key === 'workYears' && row.workYearsPending === true) ||
          (k === 'campus' && key === 'period' && !!conflictingPeriod(row));
        const value = locked || pending ? '' : (row[key] || '').trim();
        entries.push({
          sensitive,
          exact: documentNumber || (k === 'base' && exactKeys.has(key)),
          locked,
          pending,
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
