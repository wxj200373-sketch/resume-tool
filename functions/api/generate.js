// Cloudflare Pages Function — functions/api/generate.js
// 注意：这是 Cloudflare 格式，和 Vercel 的写法不同

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求体解析失败' }, 400);
  }

  const { experience, job, template } = body;

  if (!experience || !job || !job.jd) {
    return jsonResponse({ error: '缺少必要参数（经历背景或JD）' }, 400);
  }

  const apiKey = env.ZHIPU_API_KEY;
  if (!apiKey) {
    return jsonResponse({ error: '服务器未配置 ZHIPU_API_KEY，请在 Cloudflare Pages 环境变量中设置' }, 500);
  }

  const templateSection = template
    ? `\n【简历模板参考】\n请参考以下模板的结构和排版风格（不要照抄内容，只参考格式）：\n${template}\n`
    : '';

  const prompt = `你是一位资深职业顾问，专门帮助求职者根据岗位JD定制高质量简历。

【求职者的过往经历】
${experience}
${templateSection}
【目标岗位】
公司：${job.company || '未填写'}
岗位名称：${job.title || '未填写'}
JD原文：
${job.jd}

请完成以下两件事，用"---"分隔：

第一部分：岗位核心能力分析
分析这个岗位最看重的3-5项核心能力，每条用"▸"开头，简明扼要（每条一句话）。

---

第二部分：定制简历正文
基于求职者的真实经历，生成以下三个模块：

【个人优势总结】
2-3句话，突出与该岗位最匹配的核心优势，语气自信有力。

【实习 / 工作经历】
每段经历按 STAR 法则撰写：
- Situation（背景）：交代项目/任务背景
- Task（任务）：你负责的具体工作
- Action（行动）：你采取的具体措施（用数字和动词）
- Result（结果）：量化的成果或影响
每条经历用"•"开头，结果数据尽量保留原始数字。
只保留与该岗位相关的经历，不相关的删除或弱化。

【核心技能】
与岗位匹配的技能列表，每类用"▪"开头。

要求：
- 不编造求职者没有的经历和数据
- 直接输出内容，不要任何多余解释
- 语言风格简洁专业，适合国内互联网/职场简历`;

  try {
    const response = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'glm-4-flash',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      return jsonResponse({ error: `智谱API 请求失败: ${errText}` }, response.status);
    }

    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content;
    if (!text) return jsonResponse({ error: 'API 未返回有效内容' }, 500);

    return jsonResponse({ resume: text });
  } catch (err) {
    return jsonResponse({ error: err.message || '服务器内部错误' }, 500);
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
