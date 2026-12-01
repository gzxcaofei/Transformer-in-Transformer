// Shared question hygiene for the pre-step gate and the session picker.

export const TABLE_SOURCE = 'dialectic-audit'

export const META_QUESTION = /(settings|plugins?|\bjson\b|unexpected token|not found|unauthorized|\bapi\b|\bui\b|界面|按钮|下拉|上传|撤回|初始化|报错|插件.*(做完|完成|下一步|页面|设置|按钮|更新|回退|上传|初始化|状态|说明|ui|功能|改)|设置.*(页面|界面|插件|按钮|报错|错误)|按照我.*(要求|之前)|显示.*(错误|失败|json|unexpected))/i

export function isMetaQuestion(question) {
  return META_QUESTION.test(String(question || ''))
}

export function cleanQuestion(text) {
  let out = String(text || '').split('\n[table27')[0].trim()
  const cut = out.indexOf('\nYour final answer is delivered automatically')
  if (cut > 0) out = out.slice(0, cut).trim()
  const colon = out.search(/[：:]/)
  if (colon > 0 && colon < 160) {
    const prefix = out.slice(0, colon)
    if (/(请|请你|用|简要|回答|解释|说说|谈谈|分析)/.test(prefix)) {
      out = out.slice(colon + 1).trim()
    }
  }
  return out
}
