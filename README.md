# github-skill-create

```bash
npx skills add YDW99/github-skill-create --skill github-skill-create
```

用于预检本地 Agent Skill，并通过 GitHub MCP 将其发布或更新到公开仓库，推送后回读验证。

## 仓库内容

- `skills/github-skill-create/SKILL.md`：完整发布流程与安全约束
- `skills/github-skill-create/scripts/preflight.mjs`：本地预检与推送参数生成脚本
- `skills/github-skill-create/references/mit.txt`：MIT 许可证模板

## 本地预检

```bash
node skills/github-skill-create/scripts/preflight.mjs <待发布skill目录>
```

脚本会检查目录结构、frontmatter、命名、许可证及二进制文件，并输出错误与警告。

## 许可证

MIT © 2026 D.W. Yang
