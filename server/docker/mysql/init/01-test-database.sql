CREATE DATABASE IF NOT EXISTS mpe_platform_test
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON mpe_platform_test.* TO 'mpe_app'@'%';
FLUSH PRIVILEGES;

