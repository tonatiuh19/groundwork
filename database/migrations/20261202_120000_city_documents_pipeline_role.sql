-- City Pipeline-only staff (e.g. an outside architect): sees every city, logs activities and uploads
-- documents; nothing else in the admin (hard-locked to City Pipeline routes in requirePortal).
ALTER TABLE `admins` MODIFY COLUMN `role` ENUM('super_admin','admin','agent','finance','content','city_pipeline') NOT NULL DEFAULT 'admin';

-- Documents on a city (plans submitted to the city, applications, city comments, approvals).
-- Files live in the private Blob store; created_at is the upload time (shown with date + time).
CREATE TABLE IF NOT EXISTS `city_documents` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `city_id` INT UNSIGNED NOT NULL,
  `doc_type` ENUM('plans','application','city_comments','approval','other') NOT NULL DEFAULT 'plans',
  `title` VARCHAR(200) NOT NULL,
  `round_label` VARCHAR(60) DEFAULT NULL COMMENT 'e.g. 1st submittal, Resubmittal 2',
  `submitted_at` DATETIME DEFAULT NULL COMMENT 'When it was submitted to the city (UTC), if known',
  `notes` VARCHAR(1000) DEFAULT NULL,
  `blob_pathname` VARCHAR(500) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `content_type` VARCHAR(100) NOT NULL,
  `size_bytes` INT UNSIGNED NOT NULL,
  `uploaded_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Upload time (UTC)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_city_documents_blob` (`blob_pathname`),
  KEY `idx_city_documents_city` (`city_id`, `created_at`),
  CONSTRAINT `fk_city_documents_city` FOREIGN KEY (`city_id`) REFERENCES `service_cities` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_city_documents_admin` FOREIGN KEY (`uploaded_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
