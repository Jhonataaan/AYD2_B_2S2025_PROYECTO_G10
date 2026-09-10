# AYD2_B_2S2025_PROYECTO_G10

Proyecto **SGO-Logic** de Análisis y Diseño de Sistemas 2, Grupo 10.

## Fases

- `Fase1/`: Documento de Definición de Arquitectura, diagramas y presentación.
- `Fase2/`: implementación del sistema, infraestructura y simuladores.

## Inicio rápido de Fase 2

Con Docker Desktop iniciado, ejecutar desde la raíz del repositorio:

```powershell
cd Fase2
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build -d
docker compose ps -a
```

La aplicación queda disponible en <http://localhost:8080>.

Las instrucciones completas de instalación, desarrollo, migraciones y diagnóstico están en [Fase2/README.md](Fase2/README.md).

## Estructura de Fase 1

```text
.
Fase1/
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

- `Fase1/docs/informe.md`: Documento de Definición de Arquitectura (DDA), incluyendo CUN, CDU, drivers, matrices, vistas, decisiones, ADR, prototipo, conclusiones y apéndices.
- `Fase1/diagramas/fuentes/`: archivos editables de Draw.io y Pencil.
- `Fase1/diagramas/exportaciones/`: imágenes y SVG utilizados en el informe.
- Los ADR se documentan en las secciones 11 y 12 del informe; no utilizan una carpeta independiente.

## Presentación

- [Presentación en PDF](Fase1/docs/presentacion.pdf)
- [Presentación en Canva](https://canva.link/41b929752fbbb53)

## Organización de artefactos

- El contenido técnico del DDA está en `Fase1/docs/informe.md`.
- Los responsables y tickets están registrados en la tabla de distribución del informe y en Linear.
- Las fuentes editables están en `Fase1/diagramas/fuentes/`.
- Las exportaciones legibles están en `Fase1/diagramas/exportaciones/` y se enlazan desde el informe.
- Los mockups tienen su fuente en `Fase1/diagramas/fuentes/mockups.pen` y sus exportaciones en `Fase1/diagramas/exportaciones/mockups/`.
