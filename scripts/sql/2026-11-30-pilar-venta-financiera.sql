-- Registro financiero de 8Q. No escribe pilar_remitos, pilar_prendas ni stock.
-- La prueba de los pedidos se revierte. Estas tablas quedan vacías hasta un sí posterior.

CREATE TABLE IF NOT EXISTS pilar_venta_financiera (
  tn_order_id text PRIMARY KEY,
  fecha_venta date NOT NULL,
  id_remito text NOT NULL UNIQUE,
  medio_pago text NOT NULL CHECK (medio_pago IN ('mercado_pago', 'transferencia', 'otro')),
  total_cobrado numeric(14,2) NOT NULL CHECK (total_cobrado >= 0),
  descuento numeric(14,2) NOT NULL CHECK (descuento >= 0),
  logistica numeric(14,2) NOT NULL CHECK (logistica >= 0),
  envio_cliente numeric(14,2) NOT NULL CHECK (envio_cliente >= 0),
  neto_comercial numeric(14,2) NOT NULL,
  comision numeric(14,2),
  neto_real numeric(14,2),
  estado_conciliacion text NOT NULL CHECK (estado_conciliacion IN ('conciliada', 'pendiente')),
  inventario_tiendanube text NOT NULL CHECK (inventario_tiendanube = 'descontado'),
  inventario_pilar text NOT NULL CHECK (inventario_pilar = 'pendiente'),
  fuente text NOT NULL DEFAULT '8q-commands',
  motivo text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pilar_venta_conciliada_con_neto CHECK (
    (estado_conciliacion = 'pendiente' AND comision IS NULL AND neto_real IS NULL)
    OR (estado_conciliacion = 'conciliada' AND comision IS NOT NULL AND neto_real IS NOT NULL AND comision >= 0)
  )
);

CREATE TABLE IF NOT EXISTS pilar_venta_financiera_prenda (
  id bigserial PRIMARY KEY,
  tn_order_id text NOT NULL REFERENCES pilar_venta_financiera(tn_order_id) ON DELETE CASCADE,
  linea integer NOT NULL CHECK (linea > 0),
  sku text NOT NULL,
  cantidad integer NOT NULL CHECK (cantidad > 0),
  owner text NOT NULL CHECK (owner IN ('8Q', 'SCNL')),
  precio_unitario numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  descuento_asignado numeric(14,2) NOT NULL,
  logistica_asignada numeric(14,2) NOT NULL,
  neto_comercial numeric(14,2) NOT NULL,
  comision_asignada numeric(14,2),
  neto_real numeric(14,2),
  sku_maestro text NOT NULL CHECK (sku_maestro IN ('presente', 'ausente', 'sin_verificar')),
  inventario_pilar text NOT NULL CHECK (inventario_pilar = 'pendiente'),
  UNIQUE (tn_order_id, linea)
);

ALTER TABLE pilar_venta_financiera ADD COLUMN IF NOT EXISTS id_remito_pilar text;
ALTER TABLE pilar_venta_financiera ADD COLUMN IF NOT EXISTS estado_vinculo text DEFAULT 'abierto';
UPDATE pilar_venta_financiera SET estado_vinculo = 'abierto' WHERE estado_vinculo IS NULL;
ALTER TABLE pilar_venta_financiera ALTER COLUMN estado_vinculo SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE pilar_venta_financiera
    ADD CONSTRAINT pilar_venta_vinculo_chk CHECK (estado_vinculo IN ('abierto', 'vinculado'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- El alta financiera sigue siendo única por tn_order_id.
-- Un remito posterior de PILAR no se bloquea: se vincula y la venta deja de contarse en este registro.
CREATE OR REPLACE FUNCTION pilar_vincular_remito_financiero()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tn_order_id IS NOT NULL AND btrim(NEW.tn_order_id) <> '' THEN
    UPDATE pilar_venta_financiera
    SET id_remito_pilar = NEW.id_remito,
        estado_vinculo = 'vinculado'
    WHERE tn_order_id = btrim(NEW.tn_order_id)
      AND estado_vinculo = 'abierto';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pilar_remito_sin_duplicar_financiero ON pilar_remitos;
DROP TRIGGER IF EXISTS pilar_remito_vincula_financiero ON pilar_remitos;
DROP FUNCTION IF EXISTS pilar_bloquear_remito_ya_financiero();

CREATE TRIGGER pilar_remito_vincula_financiero
  AFTER INSERT ON pilar_remitos
  FOR EACH ROW
  EXECUTE FUNCTION pilar_vincular_remito_financiero();
