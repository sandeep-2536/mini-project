-- =====================================================================
-- Civic Issue Database Management System (DBMS) Architecture
-- Complete Relational DDL with Constraints, Keys, and Normalization
-- =====================================================================

CREATE DATABASE IF NOT EXISTS nagrikvoice
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE nagrikvoice;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS resolution_verification;
DROP TABLE IF EXISTS assignments;
DROP TABLE IF EXISTS complaints;
DROP TABLE IF EXISTS locations;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 1. USERS Table (Entity: User / Citizen / Officer / Supervisor / Admin)
-- 3NF: All non-key attributes depend solely on user_id primary key.
-- ---------------------------------------------------------------------
CREATE TABLE users (
  user_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  role_name ENUM('CITIZEN','FIELD_OFFICER','MUNICIPAL_OFFICER','SUPERVISOR','ADMIN') NOT NULL DEFAULT 'CITIZEN',
  department_id BIGINT UNSIGNED NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  address VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role_name),
  KEY idx_users_department (department_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. DEPARTMENTS Table
-- Stores civic functional departments, assigned supervisor, and base priority.
-- ---------------------------------------------------------------------
CREATE TABLE departments (
  department_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  department_name VARCHAR(120) NOT NULL,
  supervisor_id BIGINT UNSIGNED NULL,
  sla_hours SMALLINT UNSIGNED NOT NULL DEFAULT 72,
  base_priority DECIMAL(6,2) NOT NULL DEFAULT 50.00,
  PRIMARY KEY (department_id),
  UNIQUE KEY uq_departments_name (department_name),
  KEY idx_departments_supervisor (supervisor_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. LOCATIONS Table
-- Normalizes geographic coordinates and physical civic addresses.
-- ---------------------------------------------------------------------
CREATE TABLE locations (
  location_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  address VARCHAR(500) NOT NULL,
  city VARCHAR(100) NOT NULL,
  zip_code VARCHAR(12) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  PRIMARY KEY (location_id),
  KEY idx_locations_city_zip (city, zip_code)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. COMPLAINTS Table
-- Central Transactional Entity: Relates Citizen (user_id), Department,
-- and Location with Priority Score (B), Severity, Impact, Urgency.
-- ---------------------------------------------------------------------
CREATE TABLE complaints (
  complaint_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  department_id BIGINT UNSIGNED NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(255) NULL,
  category VARCHAR(100) NULL,
  description TEXT NOT NULL,
  evidence JSON NULL,
  priority_score DECIMAL(6,2) NOT NULL DEFAULT 0,
  severity TINYINT UNSIGNED NULL DEFAULT 3,
  impact TINYINT UNSIGNED NULL DEFAULT 3,
  urgency TINYINT UNSIGNED NULL DEFAULT 3,
  supervisor_notes TEXT NULL,
  supervisor_assessed_at DATETIME NULL,
  status ENUM('SUBMITTED','UNDER_REVIEW','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED','REJECTED')
    NOT NULL DEFAULT 'SUBMITTED',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (complaint_id),
  KEY idx_complaints_user (user_id),
  KEY idx_complaints_department_status (department_id, status),
  KEY idx_complaints_location (location_id),
  KEY idx_complaints_priority_created (priority_score DESC, created_at ASC),
  CONSTRAINT fk_complaints_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_complaints_department FOREIGN KEY (department_id) REFERENCES departments(department_id)
    ON DELETE SET NULL,
  CONSTRAINT fk_complaints_location FOREIGN KEY (location_id) REFERENCES locations(location_id)
    ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. ASSIGNMENTS Table
-- Maps a complaint to an active field officer.
-- ---------------------------------------------------------------------
CREATE TABLE assignments (
  assignment_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  complaint_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (assignment_id),
  KEY idx_assignments_complaint (complaint_id),
  KEY idx_assignments_user (user_id),
  CONSTRAINT fk_assignments_complaint FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id)
    ON DELETE CASCADE,
  CONSTRAINT fk_assignments_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. RESOLUTION_VERIFICATION Table
-- Work verification audit trail with photographic proof and supervisor approval.
-- ---------------------------------------------------------------------
CREATE TABLE resolution_verification (
  resolution_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  complaint_id BIGINT UNSIGNED NOT NULL,
  resolution_details TEXT NOT NULL,
  evidence VARCHAR(1000) NULL,
  verified_by BIGINT UNSIGNED NULL,
  verification_status ENUM('PENDING','VERIFIED','REJECTED') NOT NULL DEFAULT 'PENDING',
  supervisor_remarks TEXT NULL,
  verified_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (resolution_id),
  KEY idx_resolution_complaint (complaint_id),
  KEY idx_resolution_verifier (verified_by),
  KEY idx_resolution_status (verification_status),
  CONSTRAINT fk_resolution_complaint FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id)
    ON DELETE CASCADE,
  CONSTRAINT fk_resolution_verifier FOREIGN KEY (verified_by) REFERENCES users(user_id)
    ON DELETE SET NULL
) ENGINE=InnoDB;
