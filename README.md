# AYD2_B_2S2025_PROYECTO_G10

Proyecto **SGO-Logic — Fase 1** de Análisis y Diseño de Sistemas 2, Grupo 10.

## Estructura del repositorio

```text
.
├── README.md
├── docs/
│   ├── informe.md
│   └── presentacion.pdf
└── diagramas/
    ├── fuentes/
    │   ├── *.drawio
    │   └── mockups.pen
    └── exportaciones/
        ├── bloques/
        ├── cdu-drivers/
        ├── componentes/
        ├── Contexto/
        ├── cun/
        ├── Despliegue/
        └── mockups/
```

## Artefactos principales

- `docs/informe.md`: Documento de Definición de Arquitectura (DDA), incluyendo CUN, CDU, drivers, matrices, vistas, decisiones, ADR, prototipo, conclusiones y apéndices.
- `diagramas/fuentes/`: archivos editables de Draw.io y Pencil.
- `diagramas/exportaciones/`: imágenes y SVG utilizados en el informe.
- Los ADR se documentan en las secciones 11 y 12 del informe; no utilizan una carpeta independiente.

## Presentación

- [Presentación en PDF](docs/presentacion.pdf)
- [Presentación en Canva](https://canva.link/41b929752fbbb53)

## Credenciales locales de demostración

El seed de identidad crea o verifica estas cuentas cuando se ejecuta el servicio
`identity-seed`. Todas usan la contraseña local de demostración configurada en
`AUTH_SEED_PASSWORD`; para el entorno del curso se puede usar `123456`:

| Correo | Contraseña local | Rol |
|---|---|---|
| `cliente@megastore.com` | `123456` | Cliente |
| `atencion@megastore.com` | `123456` | Atención telefónica |
| `inventario@megastore.com` | `123456` | Inventario |
| `logistica@megastore.com` | `123456` | Logística |
| `finanzas@megastore.com` | `123456` | Finanzas |
| `admin@megastore.com` | `123456` | Administración |

Para generarlas en Docker:

```powershell
$env:AUTH_SEED_PASSWORD = "123456"
docker compose --profile tools run --rm -e AUTH_SEED_PASSWORD identity-seed
Remove-Item Env:AUTH_SEED_PASSWORD
```

Estas credenciales son únicamente para desarrollo local. No deben reutilizarse
en producción.

## Organización de artefactos

- El contenido técnico del DDA está en `docs/informe.md`.
- Los responsables y tickets están registrados en la tabla de distribución del informe y en Linear.
- Las fuentes editables están en `diagramas/fuentes/`.
- Las exportaciones legibles están en `diagramas/exportaciones/` y se enlazan desde el informe.
- Los mockups tienen su fuente en `diagramas/fuentes/mockups.pen` y sus exportaciones en `diagramas/exportaciones/mockups/`.
