-- City Pipeline-only staff (outside architect) with access to a mailbox see only city threads plus the
-- folders picked here (Mail -> Mailboxes -> access). Subfolders of a picked folder are included.
CREATE TABLE IF NOT EXISTS `mailbox_access_folders` (
  `mailbox_id` INT UNSIGNED NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `mail_folder_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`mailbox_id`, `admin_id`, `mail_folder_id`),
  KEY `idx_mailbox_access_folders_admin` (`admin_id`),
  KEY `idx_mailbox_access_folders_folder` (`mail_folder_id`),
  CONSTRAINT `fk_mailbox_access_folders_access` FOREIGN KEY (`mailbox_id`, `admin_id`) REFERENCES `mailbox_access` (`mailbox_id`, `admin_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mailbox_access_folders_folder` FOREIGN KEY (`mail_folder_id`) REFERENCES `mail_folders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
