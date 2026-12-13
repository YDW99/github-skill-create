---
name: github-skill-create
description: |
  用本插件的 GitHub MCP 工具把本地 Agent Skill 目录发布到 GitHub，并按自动索引平台
  （skills.sh、SkillsMP 等）能识别的结构落盘：skills/<name>/SKILL.md、公开仓库、LICENSE、
  frontmatter 合规，推送后回读验证。触发：“把这个 Skill 发布到 GitHub”、“push this skill
  to a repo”、“开源这个 Skill”、“更新 GitHub 上已发布的 Skill”、“发布到我的 skills 仓库”。
  不用于普通代码提交、PR、Issue、仓库搜索或 Actions 排障。
---

# GitHub Skill Create

## 适用场景与输入

仅在用户要发布、开源或更新 Agent Skill 时使用。开始前收集并确认：

- 本地 Skill 目录：默认候选 `.skills/<name>/`；路径不存在或目录里没有 `SKILL.md` 就先问，不要猜。若用户只提供压缩包，先检查内容并解压到可写工作目录。
- 目标 `owner/repo`：已有仓库还是新建；新建时确认仓库名，以及放在个人账号还是组织。
- 许可证：默认 MIT；涉及专利或算法可选 Apache-2.0；想保留文件级修改回馈可选 MPL-2.0。源技能提示 GPL/AGPL/LGPL 可能被自动索引平台拒收。
- 公开确认：索引器通常只收公开仓库，新建仓库等于把全部内容公开。创建前把仓库名和 `private: false` 报给用户，获得明确确认。

## 工具与前置条件

- 使用本插件提供的 GitHub MCP 工具，主要包括 `get_me`、`search_repositories`、`create_repository`、`push_files`、`create_or_update_file`、`create_branch` 和 `get_file_contents`；以当前会话实际加载的工具为准。
- 先运行只读 `get_me`，确认连接与授权，并取得 login 用于填写 owner。工具不可见时，引导用户在插件页安装本插件并完成 GitHub OAuth 授权。
- 调用报错（未连接、401/403、权限不足或传输持续失败）就停止并报告原始错误。不要改用 `git push`、浏览器或网页搜索顶替，再声称已发布。
- 所有创建仓库、推送、覆盖或其他写操作都必须先展示改动并取得用户明确确认。

## 发布流程

### 1. 本地预检，不通过不发布

运行：

```bash
node <本技能目录>/scripts/preflight.mjs <待发布skill目录>
```

必须通过解释器 `node` 调用，不要执行 `./scripts/preflight.mjs`。脚本输出 JSON：

- `errors`：缺 `SKILL.md`、frontmatter 不合法、name 不符合 `^[a-z0-9]+(-[a-z0-9]+)*$`、name 与目录名不同、name 超过 64 字符、description 缺失或超过 1024 字符、许可证不受支持、含二进制文件等。
- `warnings`：正文超过 500 行，或目录里有 README、CHANGELOG、`.env` 等建议复核项。

`errors` 非空就先修复；用户坚持发布时，也必须把具体拒收原因写进结果。frontmatter 的 `license` 字段可选；写了就使用标准 SPDX 标识符。联网可用时可加跑 `npx -y skills-ref validate <待发布skill目录>`；跑不了就写明未运行。

### 2. 确定目标仓库和默认分支

- 已有仓库：用 `search_repositories`（`query: "repo:<owner>/<repo>"`、`minimal_output: false`）确认仓库存在、可见性和默认分支。默认分支以返回为准，不要猜成 `main`。
- 新建仓库：获得公开确认后，用 `create_repository` 显式传 `private: false`、`description` 和 `autoInit: true`。不要依赖默认可见性；`autoInit` 用于建立可推送的默认分支。
- 仓库是私有的：不要替用户改可见性，给出手动步骤。
- 空仓库没有默认分支：用 `autoInit` 或 `create_branch` 先建分支。

### 3. 准备许可证和推送参数

- 仓库根 `LICENSE`：MIT 全文取 `references/mit.txt`，替换 `[year]` 与 `[copyright holder]`；其他协议从官方 URL 取原文，不要凭记忆重写。
- 可选 `README.md`：顶部写安装命令 `npx skills add <owner>/<repo> --skill <name>`。
- 生成参数文件：

```bash
node <本技能目录>/scripts/preflight.mjs <待发布skill目录> \
  --owner <owner> --repo <repo> --branch <默认分支> \
  --message "Add <name> skill" \
  --root LICENSE=<本地LICENSE路径> \
  [--root README.md=<本地README路径>] \
  --out <可写工作目录>/push-args.json
```

脚本把目录内每个文件映射到 `skills/<name>/<相对路径>` 并原样写入文本内容。参数文件里不得出现任何凭证。

### 4. 一次 commit 推送

- 推送前向用户展示 `owner/repo`、分支、公开可见性和待写路径，获得明确确认。
- 读取 `push-args.json`，将其中 `owner`、`repo`、`branch`、`message`、`files` 作为 `push_files` 的参数调用。
- `push_files` 会覆盖同路径已有文件，所以只放本次要发布的路径，不要顺手清理仓库里的其他内容。
- 只改一个文件时可用 `create_or_update_file`；更新已有文件必须带 `get_file_contents` 返回的 blob `sha`。
- 目标路径已存在且内容不同：这是更新，确认后才覆盖。

### 5. 回读验证

- 用 `get_file_contents` 读取 `skills/<name>/` 目录，确认 `SKILL.md` 和本次推送的一级路径存在；有 `scripts/`、`references/` 等子目录时继续列目录核对。
- 用 `get_file_contents` 读回 `skills/<name>/SKILL.md`，核对 frontmatter 的 name、description 与本地一致；必要时逐个读回其余推送文件。
- 路径报错时先列父目录或搜索真实路径，不要对同一路径盲目重试。回读没成功就不能说“已发布”。

### 6. 交代索引后续，不自动执行

- Topics 与 About：若当前 GitHub 工具没有写仓库元数据的能力，输出可复制的 Topics：`agent-skills`、`claude-skills`、`skill-md`、`claude-code-skill`，再加 2–3 个领域词；About 文案用新建时的 `description`，已有仓库则给一句新文案，让用户手动设置。
- skills.sh 需要一次真实安装才建页：`npx skills add <owner>/<repo> --skill <name>`。
- SkillsMP 等平台的收录门槛和同步状态以平台当时规则为准；不要未经核实承诺已收录。

## 输出约定

- 仓库 URL、`owner/repo`、分支、commit SHA（工具返回里有就附）。
- 实际推送的文件路径清单，以及回读验证结果。
- 预检 warnings 和已知风险。
- 需要用户手动做的项：Topics、已有仓库的 About、首次安装触发及平台收录条件。
- 只报告有工具结果支持的状态；没调通就写“未发布”。

## 失败处理

- GitHub MCP 不可用或未授权：报原始错误并停止；区分“工具未加载或调用路径不可用”和“仓库权限不足”。
- 预检 `errors`：修完再发；用户坚持时把拒收原因写进结果。
- 空仓库没有默认分支：回到步骤 2，用 `autoInit` 或 `create_branch` 建分支。
- 回读与预期不符：重读一次目录和文件，仍不符就报告差异，不要静默重推。
- 传输层错误可按 GitHub 工具的可靠性指引用较小范围请求重试一次；连续失败则停止。

## 示例

**正常发布**

输入：“把 `.skills/changelog-writer` 发布到新仓库 `my-skills`，MIT。”

执行：预检 → 报仓库名和 `private: false` 给用户确认 → `create_repository` → 写 LICENSE → 生成 `push-args.json` → 展示待写文件并再次确认 → `push_files` → 回读目录和 `SKILL.md` → 输出 URL、文件清单及手动后续项。

**工具不可用**

若 `get_me` 返回未授权或调用路径不可用：停止并写明“GitHub MCP 当前不可用，未创建仓库、未推送任何文件”，附原始错误与预检结果。`push-args.json` 已生成也只是本地文件，不算发布。
