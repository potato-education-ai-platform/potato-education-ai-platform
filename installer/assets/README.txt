EduPotato 单机演示版 v{{VERSION}}
=================================

本版（v{{VERSION}}）安装与图标说明：
- 安装向导可选择程序安装目录；默认仍为 %LOCALAPPDATA%\Programs\EduPotato。
- 安装包保持每用户、免管理员权限。请选择当前用户有写入权限的目录；不要选择
  C:\Program Files、C:\Windows 等受保护位置，否则安装会因权限不足失败并回滚。
- 程序安装位置与用户数据相互独立：无论安装到哪里，数据仍固定保存在
  %LOCALAPPDATA%\EduPotatoData，升级或卸载不会随程序目录移动或删除。
- 安装向导的左侧插图与顶部横幅、安装包/卸载项、开始菜单与桌面快捷方式、
  浏览器标签页以及安装目录内的 edupotato.ico 均使用本版提供的马铃薯教育品牌图标。

启动：开始菜单或桌面上的 “EduPotato Demo” 快捷方式。
停止：关闭浏览器不会停止本机服务；可在 Windows 任务管理器结束 EduPotato 的 java / mysqld 进程，
      或运行安装目录 scripts\stop-demo.ps1。

本机访问地址：http://127.0.0.1:18080/
数据与日志目录：%LOCALAPPDATA%\EduPotatoData\
  mysql-data\   本机数据库数据
  config\       本机生成的数据库演示配置（包含随机本地凭据）
  logs\         MySQL 与后端日志
  run\          本次启动的进程编号

演示账号（由后端 seed 写入；首次登录会要求改密）：
  管理员  admin      / 12345
  教师    TEA12345   / 12345678
  学生    STU12345   / 123456
  家长    PAR12345   / 1234567
  注意：根目录离线 index.html 演示的管理员初始密码 admin12345 不适用于本安装包。
  本 MSI 使用后端 seed 的 admin / 12345；首次登录会强制要求修改初始密码。

说明：
- 这是单机演示安装包，默认仅监听 127.0.0.1，不开放局域网。
- 卸载会移除程序、开始菜单与桌面快捷方式；默认保留 %LOCALAPPDATA%\EduPotatoData 数据。
- 支付、短信、直播推流、真实文件上传、设备管控、健康遥测等未接入能力在本演示版中保持明确边界。
- 本安装包不包含任何 AI Provider 的真实 API Key；需要使用 AI 时请在管理后台自行配置。
