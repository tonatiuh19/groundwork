-- Company main line, read by every email, text, PDF, signature and the public site (office_address already exists).
INSERT IGNORE INTO system_settings (setting_key, setting_value, description)
VALUES ('office_phone', '(866) 864-7506', 'Company main phone line shown to customers (emails, texts, PDFs, signatures, website).');
