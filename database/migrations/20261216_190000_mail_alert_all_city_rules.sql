-- Mail: per-mailbox "alert on every email", CRM rules that match City Pipeline contacts.
-- One ALTER per column (TiDB Cloud Serverless).
ALTER TABLE `mailboxes` ADD COLUMN `alert_all_mail` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Bell + text for every inbound email, not only CRM people / city contacts';
ALTER TABLE `mail_rules` MODIFY COLUMN `person_kind` ENUM('any_crm','client','lead','affiliate','contractor','contact','city_contact') DEFAULT NULL;
ALTER TABLE `mail_rules` ADD COLUMN `city_id` INT UNSIGNED DEFAULT NULL COMMENT 'person_kind city_contact: only this city (NULL = any city)';
ALTER TABLE `mail_rules` ADD CONSTRAINT `fk_mail_rules_city` FOREIGN KEY (`city_id`) REFERENCES `service_cities` (`id`) ON DELETE CASCADE;
