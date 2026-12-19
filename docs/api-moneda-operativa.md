# Moneda operativa en la API móvil

## Configuración de la cuenta

Consultar `GET /api/company-settings/operating-currency` con `X-Clerk-Authorization`
y `X-SubUser-Token`. La cuenta se obtiene de la sesión. La respuesta es privada
y tiene `Cache-Control: private, no-store`.

```json
{
  "operatingCurrency": {
    "country": "CL",
    "code": "CLP",
    "minorUnits": 0,
    "revision": 1,
    "locked": false
  },
  "canChange": true
}
```

`PUT /api/company-settings/operating-currency` recibe `country`, `code` y
`expectedRevision`. El dueño puede guardar la selección mientras la cuenta sea
elegible y esté habilitado `OPERATING_CURRENCY_SELECTION`. Un conflicto de
revisión o bloqueo devuelve HTTP 409. El alta por `POST /api/auth/setup` admite
`operatingCountry` y `operatingCurrency` y devuelve la configuración elegida.
El alta antigua mantiene el valor predeterminado de República Dominicana y DOP.

En producción, `OPERATING_CURRENCY_SELECTION=false` pausa nuevas selecciones.
Los importes se guardan como enteros de hasta 2.147.483.647 unidades mínimas,
el mismo límite de almacenamiento de las versiones anteriores.

## Integración del cliente

1. Leer la configuración al iniciar sesión, al cambiar de cuenta y al recuperar
   conexión. Guardarla con la clave de cuenta, empleado y revisión.
2. En las solicitudes comerciales autenticadas enviar el encabezado
   `X-Operating-Currency` con la moneda y revisión vigentes, por ejemplo
   `CLP:1`. Ante HTTP 401, consultar primero la sesión y la moneda. Una sesión
   móvil antigua sin este encabezado conserva acceso comercial para DOP en
   revisión cero y puede consultar los endpoints de configuración.
3. Los campos comerciales con sufijo `Cents` conservan su nombre y transportan
   enteros en unidades mínimas. Un importe de 125.50 USD se envía como 12550;
   125 CLP se envía como 125. Usar `minorUnits` para leer entradas, imprimir,
   exportar y mostrar totales. Facturación de la suscripción y documentos
   fiscales siguen sus propios contratos.
4. Al encolar una venta o un cobro por `POST /api/cash-shifts/operations`,
   guardar `cashOperation.operatingCurrency` como `{ "code": "CLP", "revision": 1 }`
   junto al identificador estable. El encabezado autentica la versión de la
   sesión actual. El objeto de la cola conserva la versión en que se registró
   el importe. Ante HTTP 409 y `OPERATING_CURRENCY_CONFLICT`, conservar el
   registro local para revisión. Los registros previos representan DOP en
   revisión cero.

La configuración de moneda y la del control de caja también se incluyen en
`GET /api/auth/me` y `GET /api/cash-shifts`, respectivamente. La compilación
Android debe comprobar estos flujos antes de habilitar el selector.
