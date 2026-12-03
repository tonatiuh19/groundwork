-- Email attachments too big to attach (over 35 MB per email) go out as secure download links instead.
-- The file stays in the private Blob store; the link carries a random token (only its SHA-256 is stored)
-- and works for 30 days. The daily billing cron removes expired rows and their files.
CREATE TABLE IF NOT EXISTS `mail_shared_files` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `token_hash` CHAR(64) NOT NULL,
  `blob_pathname` VARCHAR(500) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `content_type` VARCHAR(120) NOT NULL,
  `size_bytes` INT UNSIGNED NOT NULL,
  `mailbox_id` INT UNSIGNED DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `download_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mail_shared_files_token` (`token_hash`),
  KEY `idx_mail_shared_files_expires` (`expires_at`),
  CONSTRAINT `fk_mail_shared_files_mailbox` FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_mail_shared_files_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
