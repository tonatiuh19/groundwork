-- Designed email signatures. owner_kind: admin (a staff member's own, used on their personal mailbox),
-- mailbox (a shared mailbox), company (owner_id 0: legal line, promo banner, default design).
-- fields_json holds the design fields (titles EN / ES, phone, socials, toggles); the HTML is rendered
-- at send time so the booking link, photo and banner are always current.
CREATE TABLE IF NOT EXISTS `email_signatures` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `owner_kind` ENUM('admin','mailbox','company') NOT NULL,
  `owner_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `design` VARCHAR(20) NOT NULL DEFAULT 'classic',
  `fields_json` JSON DEFAULT NULL,
  `default_new` ENUM('full','short','none') NOT NULL DEFAULT 'full',
  `default_reply` ENUM('full','short','none') NOT NULL DEFAULT 'short',
  `updated_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_email_signatures_owner` (`owner_kind`, `owner_id`),
  CONSTRAINT `fk_email_signatures_admin` FOREIGN KEY (`updated_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
