-- 假条管理 - Supabase 数据库结构
-- 用法：去 Supabase -> 左边 SQL Editor -> 新建查询 -> 把这整个文件粘贴进去 -> 点 Run
-- 只要运行一次。运行成功后，再去 Settings -> API 复制 Project URL 和 anon key，填进 config.js

-- 1) 成员表：名字 + 密码哈希 + 假条余额
create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  password_hash text not null default '',
  balance int not null default 0,
  created_at timestamptz not null default now()
);

-- 2) 干活申报表：执勤 / 拍摄出勤 / 帮忙干活，管理员同意才到账
create table if not exists work_reports (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references members(id) on delete cascade,
  member_name text not null,
  type text not null,
  amount int not null,
  status text not null default 'pending',
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- 3) 抢假条场次表：日期 + 名额 + 开放时间
create table if not exists slots (
  id uuid primary key default gen_random_uuid(),
  date text not null,
  quota int not null,
  open_time text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

-- 4) 接龙 / 抢到记录表：谁抢到了哪一场，顺序就是抢到的顺序
create table if not exists grabs (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid references slots(id) on delete cascade,
  member_id uuid references members(id) on delete cascade,
  member_name text not null,
  cancelled boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5) 流水表：每一笔假条进出都要留痕
create table if not exists ledger (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references members(id) on delete cascade,
  member_name text not null,
  change int not null,
  reason text not null default '',
  kind text not null default 'earn',
  created_at timestamptz not null default now()
);

-- 6) 设置表：管理员密码哈希等
create table if not exists settings (
  key text primary key,
  value text not null default ''
);

-- 管理员初始密码是 123456，下面这行是 123456 的 SHA-256 哈希，
-- 不是明文密码。进后台后马上改密码，改完旧密码就失效。
insert into settings (key, value)
values ('admin_password_hash', '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92')
on conflict (key) do nothing;

-- 允许匿名访问（anon key）：这个小工具没有登录服务器，
-- 靠每人自己的密码 + 管理员密码来防冒用。
-- 正式使用时，建议在 Supabase 里打开 Row Level Security 并按需收紧规则。
alter table members disable row level security;
alter table work_reports disable row level security;
alter table slots disable row level security;
alter table grabs disable row level security;
alter table ledger disable row level security;
alter table settings disable row level security;
