// Cloudflare Pages Function — functions/api/extract.js
// 处理文件识别：经历提取 / JD图片解析

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求体解析失败' }, 400);
  }

  const { mode, fileType, fileBase64 } = body;

  if (!mode || !fileType || !fileBase64) {
    return jsonResponse({ error: '缺少必要参数（mode / fileType / fileBase64）' }, 400);
  }

  const apiKey = env.ZHIPU_API_KEY;
  if (!apiKey) {
    return jsonResponse({ error: '服务器未配置 ZHIPU_API_KEY' }, 500);
  }

  const isImage = fileType.startsWith('image/');
  const isTxt = fileType === 'text/plain';

  if (!isImage && !isTxt) {
    return jsonResponse({ error: 'PDF 暂不支持，请转成图片（截图）后再上传，或直接粘贴文字' }, 400);
  }

  const prompt = mode === 'jd'
    ? `这是一张招聘岗位的图片或文档，请识别并提取以下信息，以 JSON 格式输出，不要输出任何其他内容：
{
  "company": "公司名称",
  "title": "岗位名称",
  "jd": "完整的职位描述原文（JD），保留所有要求细节"
}
如果某项信息识别不到，对应字段填空字符串。`
    : `这是一份简历文件，请提取其中所有的工作经历、实习经历、项目经历、技能等内容，整理成清晰的纯文本格式输出。保留时间、公司名称、职位、具体职责和成果数据。不要输出任何额外说明。`;

  try {
    let messages;

    if (isImage) {
      messages = [{
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: { url: `data:${fileType};base64,${fileBase64}` }
          },
          { type: 'text', text: prompt }
        ]
      }];
    } else {
      // txt：base64解码后直接放进 prompt
      const textContent = atob(fileBase64);
      messages = [{
        role: 'user',
        content: `${prompt}\n\n文件内容如下：\n${textContent}`
      }];
    }

    const response = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: isImage ? 'glm-4v-flash' : 'glm-4-flash',
        max_tokens: 1024,
        messages
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      return jsonResponse({ error: `API 请求失败: ${errText}` }, response.status);
    }

    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content;

    // 统一安全处理：确保 text 是字符串
    let textStr = '';
    if (text === undefined || text === null) {
      textStr = '';
    } else if (typeof text !== 'string') {
      textStr = String(text);
    } else {
      textStr = text;
    }
    textStr = textStr.trim();

    if (!textStr) {
      return jsonResponse({ error: 'API 未返回有效内容' }, 500);
    }

    if (mode === 'jd') {
      try {
        // 移除 markdown 代码块标记
        const clean = textStr.replace(/```json\s*|```\s*/g, '').trim();
        const parsed = JSON.parse(clean);
        return jsonResponse(parsed);
      } catch (err) {
        // JSON 解析失败，返回原始文本
        return jsonResponse({ company: '', title: '', jd: textStr });
      }
    } else {
      // 简历模式
      return jsonResponse({ text: textStr });
    }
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
