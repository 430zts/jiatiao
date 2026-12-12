# 假条管理 — 部署说明

给宣传部用的假条管理网站：干活攒假条，管理员同意才到账，到点抢名额。

## 这个网站是干嘛的

- 成员自己加名字，设自己的密码（至少 4 位），以后选“我是”谁要输那个人的密码，防冒用。
- 干活只留三种：执勤 2 张、拍摄出勤 2 张、帮忙干活自己选 1-5 张。
- 申报后是“待审批”，管理员在后台点同意才到账，点不同意要写原因。
- 管理员开抢：定日期、名额、开放时间。到点前按钮是灰的，有倒计时；到点自动开放。
- 有存假条才能抢，一场只能抢一次，抢到当场用掉 1 张，取消退回 1 张。
- 每个人只能看到自己的假条数和自己的流水，管理员能看到全部。
- 管理员端要输密码才能进，初始密码是 **123456**，进去后马上改掉。

## 部署步骤（4 步）

### 第 1 步：把代码放到 GitHub

1. 打开 https://github.com ，登录账号 `430ZTS`。
2. 点右上角 `+` → `New repository`，仓库名写 `jiatiao`，选 Public，点 `Create repository`。
3. 在新建的仓库页面点 `uploading an existing file`，把这个文件夹里的全部文件都上传：
   `index.html`、`app.js`、`style.css`、`config.js`、`supabase-schema.sql`、`README.md`
4. 点 `Commit changes`。

### 第 2 步：用 Vercel 部署，拿到链接

1. 打开 https://vercel.com ，点登录，选“用 GitHub 登录”。
2. 点 `Add New…` → `Project`，找到 `jiatiao` 这个仓库，点 `Import`。
3. 其他什么都不用改，直接点 `Deploy`，等一两分钟。
4. 部署好后会给你一个链接，比如 `https://jiatiao.vercel.app`，这就是大家打开的地址。
5. 以后改了代码，重新上传到 GitHub，Vercel 会自动重新部署，链接不变。

### 第 3 步：接 Supabase 数据库（大家才能共用数据）

不接这一步，网站也能打开，但数据只存在每台手机自己的浏览器里，换手机就看不到，抢名额也不互通。

1. 打开 https://supabase.com ，用邮箱注册，登录。
2. 点 `New project`，项目名写 `jiatiao`，设一个数据库密码（自己记好），地区选 Singapore，点 `Create new project`，等几分钟。
3. 左边点 `SQL Editor` → `New query`，把 `supabase-schema.sql` 里的全部内容粘贴进去，点 `Run`。成功后就建好了 6 张表。
4. 左边点 `Settings` → `API`，复制 `Project URL` 和 `anon public` key。
5. 打开 `config.js`，把这两个值填进去：
   - `SUPABASE_URL: "https://你的项目.supabase.co"`
   - `SUPABASE_ANON_KEY: "eyJhbGciOi…很长一串"`
6. 把改好的 `config.js` 重新上传到 GitHub，Vercel 会自动重新部署。
7. 打开网站顶上应该显示“已接数据库，所有手机共用数据”，而不是“未接数据库，仅本机可用”。

注意：只填 `anon public` key，千万不要填 `service_role` key。

### 第 4 步：两个人一起测试

1. 用两台手机打开 Vercel 的链接。
2. 手机 A：加名字“张三”，设密码，申报一次执勤。
3. 手机 B：用管理员密码 `123456` 进管理员端，点同意，张三的假条应该变成 2 张。
4. 管理员开一场抢，名额 2 个，开放时间设成 1 分钟后。
5. 到点后手机 A 抢一张，余额变 1 张，接龙名单里出现张三；手机 B 换个名字抢，也能看到同一份名单。
6. 都对了，再把管理员密码改成只有你知道的，正式发到群里用。

## 文件说明

| 文件 | 作用 |
| --- | --- |
| `index.html` | 网站页面 |
| `app.js` | 全部功能：加人、密码、申报、审批、抢假条、流水 |
| `style.css` | 样子 |
| `config.js` | 只填 Supabase 地址和钥匙，其他不用动 |
| `supabase-schema.sql` | 数据库建表语句，在 Supabase 里运行一次 |
| `README.md` | 就是这份说明 |

## 出问题怎么办

- 打开是空白：先看顶上的横幅写的是什么；再检查 `config.js` 有没有填错、引号有没有少。
- 显示“数据库连接失败”：一般是 `supabase-schema.sql` 还没运行，或者 URL / key 复制错了。
- 两个人数据不一样：说明还在“仅本机可用”模式，`config.js` 没接上，回到第 3 步。
- 忘了成员密码：管理员在后台成员名单里点“重置密码”。
- 忘了管理员密码：去 Supabase 的 `settings` 表，把 `admin_password_hash` 改回 `8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92`（这是 123456），再用 123456 进去马上改掉。
