# GitHub 贡献记录验证

用于确认 `job-lens` 仓库的提交作者邮箱与 GitHub 账号关联。

## 当前提交作者

- 作者名：`aspire-t`
- 作者邮箱：`zhijianwubu@gmail.com`
- 默认分支：`main`
- 仓库可见性：公开

## 贡献图计入条件

GitHub Profile 贡献图会计入满足以下条件的提交：

1. 提交位于默认分支或 `gh-pages` 分支。
2. 仓库不是 fork，且为公开仓库，或账号开启了私密贡献展示。
3. 提交作者邮箱已在 GitHub 账号中验证并关联。
4. 提交日期在贡献图统计范围内。

## 验证方式

```bash
git clone git@github.com:aspire-t/job-lens.git
git log --format='%H%n%an <%ae>%n%ad' --date=iso -5
```

期望输出中的作者邮箱为：

```text
zhijianwubu@gmail.com
```

如果邮箱正确但贡献图仍未更新，请在 GitHub 的 `Settings -> Emails` 中确认该邮箱已验证，并等待贡献图缓存刷新。
