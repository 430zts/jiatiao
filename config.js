// 假条管理 - 数据库配置
// 这是唯一需要你改的文件。改好后重新部署，手机上就能共用数据了。
//
// 怎么填：
// 1) 去 Supabase 新建一个项目
// 2) 在 Supabase 左边点 SQL Editor，把 supabase-schema.sql 里的内容粘贴进去，点 Run
// 3) 在 Supabase 左边点 Settings -> API，复制 Project URL 和 anon public key
// 4) 把下面两个空填上，保存，上传到 GitHub，Vercel 会自动重新部署
//
// 注意：这里填的是 anon key（公开的钥匙），不是 service_role key，
// 千万不要把 service_role key 填到这里，别人拿到它就能改全部数据。

window.JIATIAO_CONFIG = {
  // 例子：https://abcdefghijklm.supabase.co
  SUPABASE_URL: "https://wdzgmtayvdxgqfdgdfgl.supabase.co",
  // 例子：eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIs...
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndkemdtdGF5dmR4Z3FmZGdkZmdsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNTM1MzUsImV4cCI6MjExMjYyOTUzNX0.2q_Afi08Ptg2bmOWa9cqY2H3VZTAXsTT0TK5I5bP-jc"
};

// 如果上面两个都还是空的，网站会显示“未接数据库，仅本机可用”，
// 数据只存在这台手机的浏览器里（localStorage），换手机就看不到。
// 接上 Supabase 之后，所有手机共用一个数据库。
