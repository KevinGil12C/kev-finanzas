-- ============================================================
--  KevFinanzas · Esquema de base de datos Multi-Perfil
--  Motor: MySQL 8 / MariaDB (compatible con cPanel / phpMyAdmin)
--  Autor: Kevin Jesus Coyote Gil (@KevinGil12C)
-- ============================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- Si tu proveedor ya creó la base de datos en cPanel, omite estas dos líneas.
-- CREATE DATABASE IF NOT EXISTS kevfinanzas
--   CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- USE kevfinanzas;

-- ------------------------------------------------------------
--  Usuarios / Perfiles
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre          VARCHAR(100) NOT NULL,
  username        VARCHAR(60) NOT NULL,
  pin_hash        VARCHAR(255) NOT NULL,
  avatar_color    VARCHAR(20) NOT NULL DEFAULT '#0F766E',
  tema_preferido  ENUM('system','light','dark') NOT NULL DEFAULT 'system',
  color_acento    VARCHAR(20) NOT NULL DEFAULT '#0F766E',
  creado_en       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
--  Sesiones (Cookies HttpOnly)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id  INT UNSIGNED NOT NULL,
  token_hash  VARCHAR(64) NOT NULL,
  user_agent  VARCHAR(255) NULL,
  expira_en   DATETIME NOT NULL,
  creado_en   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sesiones_token (token_hash),
  KEY idx_sesiones_usuario (usuario_id),
  KEY idx_sesiones_expira (expira_en),
  CONSTRAINT fk_sesiones_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
--  Categorías por Usuario
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categorias (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id        INT UNSIGNED NOT NULL,
  nombre            VARCHAR(100) NOT NULL,
  tipo              ENUM('ingreso','egreso') NOT NULL,
  icono             VARCHAR(50) NOT NULL DEFAULT 'category',
  color             VARCHAR(20) NOT NULL DEFAULT '#0F766E',
  es_gasto_hormiga  TINYINT(1) NOT NULL DEFAULT 0,
  activa            TINYINT(1) NOT NULL DEFAULT 1,
  creado_en         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuario_categoria (usuario_id, nombre),
  KEY idx_categorias_usuario (usuario_id),
  KEY idx_categorias_tipo (tipo),
  CONSTRAINT fk_categorias_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
--  Movimientos por Usuario
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS movimientos (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id      INT UNSIGNED NOT NULL,
  tipo            ENUM('ingreso','egreso') NOT NULL,
  monto           DECIMAL(12,2) NOT NULL,
  fecha           DATE NOT NULL,
  periodo         VARCHAR(20) NOT NULL,
  quincena        ENUM('Quincena 1','Quincena 2') NOT NULL,
  categoria_id    INT UNSIGNED NULL,
  medio_pago      ENUM(
                    'Cuenta Bancaria / Débito',
                    'Billetera / Físico',
                    'Tarjeta de Crédito'
                  ) NOT NULL DEFAULT 'Billetera / Físico',
  nota            VARCHAR(255) NULL,
  creado_en       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mov_usuario (usuario_id),
  KEY idx_mov_fecha (fecha),
  KEY idx_mov_periodo (periodo),
  KEY idx_mov_tipo (tipo),
  KEY idx_mov_categoria (categoria_id),
  KEY idx_mov_medio (medio_pago),
  CONSTRAINT fk_movimientos_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_movimientos_categoria
    FOREIGN KEY (categoria_id) REFERENCES categorias (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
