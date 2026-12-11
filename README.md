# SAFP

Plataforma de seguimiento académico y de práctica para programas técnicos laborales.
HTML + JavaScript (sin build) · Supabase (Auth, Postgres, Storage) · Vercel.

## Roles y módulos (según la matriz de requerimientos)
| Rol | Módulos |
|---|---|
| Coordinador | Panel · Novedades (aprobar/rechazar con trazabilidad) · Estudiantes (con acudiente) · Docentes (vinculación a programa, módulo y ficha) · Cartas descriptivas (con resultados de aprendizaje y versión) · Seguimiento en aula · Casos especiales (estado de la atención) · Estado de las prácticas y convenios · Reportes e informes (novedades por motivo/programa/año, asistencia y riesgo de deserción, informe institucional) · Alertas · Avisos |
| Coordinador administrativo y financiero | Panel financiero · Ejecución de programas (cupos, matrícula, horas programadas vs dictadas, práctica y convenios) · Metas · Egresados y empleabilidad · Comparativo histórico · Presupuesto · Costos (por programa y por estudiante) · Recaudo y cartera · Becas y descuentos · Honorarios y horas dictadas · Impacto de la deserción · Rendición de cuentas · Alertas (desviación presupuestal y metas) |
| Docente | Seguimiento en aula (asistencia, procesos cognitivos, casos y compromisos) · Valoraciones por resultado de aprendizaje · Historial del estudiante · Mi grupo (asistencia y desempeño, Excel/PDF) · Cartas (lectura) · Novedades (lectura) |
| Docente de práctica | Registro de seguimiento, visitas y hallazgos (Excel) · Bitácora de seguimiento (5 seguimientos: individual, líder, individual, líder, cierre; Excel) · Cronograma de seguimiento (proyección) · Evaluación de la práctica (PDF) · Tutor empresarial (Excel) · Documentos por periodo · Estado del convenio · Gestión de la ARL · Alertas de práctica (fin de módulo ligado al NRC, y fin del proceso, separadas; sin alerta de horas pendientes) · Novedades (lectura) |
| Administrador del sistema | Usuarios y roles · Auditoría · Autorizaciones de datos · Matriz de acceso · Avisos · Centro de exportación · Importar estudiantes · Formulario de novedades · Programas |
| *(sin cuenta)* Estudiantes | No inician sesión: reportan novedades desde la landing `/reportar` |

Las filas de la matriz de Coordinador, Coordinador administrativo y financiero y Docente aún no están diligenciadas por sus áreas: sus módulos siguen lo propuesto en la matriz y deben validarse con cada rol. Los del Docente de práctica siguen sus respuestas.

## 1. Supabase
1. Crea un proyecto en supabase.com.
2. SQL Editor → pega y ejecuta `supabase/schema.sql` completo.
3. Authentication → Providers → Email activo. Para producción deja activa la confirmación de correo.
4. Authentication → URL Configuration → agrega tu URL de Vercel (y la de SharePoint si aplica) en *Site URL* y *Redirect URLs*.
5. Project Settings → API: copia **Project URL** y **anon public key** a `config.js`. Nunca uses la `service_role`.

## 2. Primer administrador
1. Abre la app, pestaña *Solicitar acceso* y regístrate.
2. En SQL Editor: `update public.perfiles set rol = 'admin' where email = 'tu-correo@dominio';`
3. Entra de nuevo. Desde *Usuarios y roles* asignas los demás roles (coordinador, docentes, etc.).

> ¿Ya instalaste una versión anterior?
> - **Módulos por rol (esta versión):** ejecuta además `supabase/migracion_modulos_roles.sql`, después de `migracion_formulario_upb.sql`.
> - **Formato institucional:** ejecuta además `supabase/migracion_formulario_upb.sql`, después de `migracion_sin_estudiante.sql`.
> - **Quitar el rol estudiante:** después de lo anterior ejecuta `supabase/migracion_sin_estudiante.sql` (ejecuta la parte 1 sola y luego las partes 2 y 3). Instalación nueva: solo `schema.sql`.
> - Sin rol admin: ejecuta `supabase/migracion_admin.sql` (partes 1, 2 y 3, en ese orden) y después `supabase/migracion_modulos_admin.sql`.
> - Con rol admin ya instalado: ejecuta solo `supabase/migracion_modulos_admin.sql`.

## Módulos del administrador (según la matriz, requerimientos transversales)
| Módulo | Qué hace |
|---|---|
| Acceso y permisos (REQ-048) | Usuarios y roles, activar/desactivar cuentas, auditoría de cambios |
| Protección de datos (REQ-049) | Autorización de tratamiento de datos al ingresar (queda registrada), reporte de quién aceptó, matriz de acceso por rol |
| Notificaciones (REQ-050) | Aviso en la plataforma a coordinación cuando un estudiante reporta una novedad; el administrador solo ve cifras |
| Exportación (REQ-051) | Listados en Excel (CSV) o PDF desde el centro de exportación |
| Integración (REQ-052) | Importación masiva de estudiantes desde CSV (el administrador importa sin poder leer la tabla) y gestión de programas |

Pendiente: envío de avisos por **correo** (requiere SMTP y una función en Supabase).
El texto de la autorización de datos en `app.js` (`POLITICA`) es de **ejemplo**: debe revisarlo el área jurídica y completar los datos marcados con [corchetes].
4. Los estudiantes no tienen cuenta. Al reportar una novedad se vincula solo a la matrícula si el documento coincide.

## 3. Vercel
- Opción A: sube esta carpeta a un repositorio de GitHub e impórtalo en vercel.com (Framework: *Other*, sin build command).
- Opción B: `npm i -g vercel && vercel --prod` dentro de la carpeta.
`vercel.json` ya incluye cabeceras de seguridad (CSP) y permite ser incrustada solo por `*.sharepoint.com`.

## 4. SharePoint
SharePoint Online **no ejecuta** un `.html` subido a una biblioteca (lo descarga). Lo correcto es publicar en Vercel y mostrarlo en SharePoint:
- Enlace en el menú o página del sitio, o
- Web part **Insertar (Embed)** con la URL de Vercel. Un administrador del sitio debe permitir el dominio en *Configuración del sitio → Seguridad de campos HTML*.

La seguridad no depende de SharePoint: depende de **Supabase Auth + RLS**. Cada consulta pasa por las políticas de `schema.sql`, así que sin sesión válida y rol correcto la base no devuelve datos, aunque alguien conozca la URL.

## Seguridad: puntos a tener en cuenta
- La *anon key* es pública por diseño; la protección son las políticas RLS. No la trates como secreto, pero tampoco publiques la `service_role`.
- Registro abierto: aplica la sección 6 de `schema.sql` para limitar a tu dominio.
- Cualquier cuenta registrada puede leer programas y cartas descriptivas. Si no lo quieres, cambia `mi_rol() is not null` por una lista de roles en las políticas `programas_ver`, `cartas_ver` y `st_cartas_ver`.
- El administrador gestiona cuentas, roles y programas, pero no puede leer datos académicos. Cada cambio de rol o de estado de cuenta queda en la auditoría, y el sistema impide quedarse sin administradores activos.
- Casos especiales (tabla `aula`) solo los ven docentes y coordinación.
- Datos personales de estudiantes: aplica la Ley 1581 de 2012 (autorización, finalidad, conservación). Define con la unidad quién accede y por cuánto tiempo.
- Activa copias de seguridad en Supabase (plan Pro) antes de operar con datos reales.


## Landing de reporte para estudiantes (sin cuenta)
- Enlace: `https://TU-APP.vercel.app/reportar` (archivos `reportar.html` y `reportar.js`). El administrador lo ve en *Formulario de novedades* con el código `<iframe>` listo.
- Campos, tomados del formato institucional (PDF *Seguimiento Estudiantil Programas Técnicos laborales*): aceptación de la política de datos (Sí/No), ID UPB, nombres y apellidos, programa de formación, motivo (Inasistencia, Dificultad académica, Situación personal, Otra situación) y descripción. Se añaden, opcionales: fechas de la inasistencia, soporte (PDF o imagen ≤ 5 MB) y contacto.
- **Antes de publicar:** el PDF muestra el texto de la autorización cortado. Pega el texto completo en `POLITICA_TEXTO` (arriba de `reportar.js`) y valida con jurídica la versión final.
- El ID UPB se compara con la matrícula (columna *ID UPB* de Estudiantes): si coincide, la novedad aparece como «En matrícula».
- Límites de abuso: 5 reportes por ID UPB y hora, 40 por minuto en total, campo trampa anti-bots y código de acceso opcional (se configura en la misma pantalla de administración).
- En SharePoint: *Insertar (Embed)* con el enlace (o el `<iframe>`); un administrador debe permitir el dominio en *Seguridad de campos HTML*. SharePoint controla quién ve la página, pero el enlace sigue siendo público para quien lo conozca.
- El personal que inicia sesión dentro de un iframe puede fallar en Safari o con cookies de terceros bloqueadas: debe usar el enlace directo.

## Catálogo de la unidad (notas)
Estudiantes tiene *Oferta* (Abierta (Noche), Colegios (Entre semana), Colegios Fin de Semana, Convenios (Colegios)), *Sede* (Bello, Envigado, Medellín, Marinilla), *Semestre* (I, II), *Año* y *Periodo*. La importación CSV acepta estas columnas.

## Alertas y correo
Las alertas de práctica se muestran en la plataforma y pueden generar avisos internos con el botón *Generar avisos* (o programando `generar_alertas_practica()` con pg_cron, ver comentario al final de `schema.sql`). El **envío por correo no está implementado**: requiere un servicio de correo (por ejemplo una Edge Function de Supabase con SMTP o Resend) y la aprobación de TI.

## Criterios propuestos (ajustar con la unidad)
- Riesgo de deserción: alto si inasistencia ≥ 25 % o 4 ausencias; medio si ≥ 15 % o 2 ausencias (mínimo 3 sesiones).
- Alertas: ausencias reiteradas = 3 o más en 30 días; novedades sin resolver = 3 días o más; fin de módulo = 7 días antes del fin del NRC; fin del proceso = 15 días antes.
- Rúbrica de evaluación de la práctica: 5 criterios (responsabilidad, competencia técnica, trabajo en equipo, comunicación, puntualidad) hasta que la institución entregue el formato oficial.


## Consulta de estado para el estudiante
Sin cuenta: en `reportar.html` la pestaña «Consultar mi solicitud» pide el **radicado** (p. ej. NV-7K3Q9X, que se muestra al enviar) y el **ID UPB**.
Muestra estado (Recibida · en revisión / En gestión / Aprobada / No aprobada), fechas y el **mensaje de la Coordinación**. No expone descripción, contacto ni soporte.
Seis intentos fallidos por ID UPB en 15 minutos bloquean temporalmente la consulta. El coordinador escribe el mensaje y cambia el estado en «Novedades».
Migración: `supabase/migracion_consulta_estado.sql` (ya incluida en schema.sql para instalaciones nuevas). Enlace directo: `reportar.html#consulta`.


## Quién responde las novedades
- **Docente:** ve y responde las novedades de los programas a los que está vinculado (Coordinador → Docentes → Vincular docente). Escribe el mensaje, cambia el estado (En gestión, Aprobar, Rechazar) y el estudiante lo ve al consultar su radicado. Recibe un aviso cuando llega una novedad de su programa.
- **Coordinador (supervisor):** «Novedades por programa» muestra por programa los pendientes, en gestión, resueltas, la más antigua sin atender y el tiempo promedio de respuesta, y avisa si un programa no tiene docente vinculado. Puede abrir las novedades de un programa e intervenir.
- **Docente de práctica:** solo lectura. **Administrador:** sin acceso.
- Migración: `supabase/migracion_responde_docente.sql` (después de `migracion_consulta_estado.sql`; ya incluida en schema.sql).

## Alcance del docente (según su vinculación)
El docente solo ve lo del programa al que lo vincula el Coordinador (Docentes → Vincular docente): novedades y soportes, cartas descriptivas, estudiantes, seguimiento en aula y valoraciones. Si la vinculación indica un **módulo**, solo ve las cartas de ese módulo; sin módulo ve todos los del programa. Migración: `supabase/migracion_alcance_docente.sql` (incluye lo de `migracion_responde_docente.sql`).

## Vinculación de docentes y control de carga
Coordinador → Docentes → Vincular docente: además de programa, módulo y NRC se registran **oferta, sede, semestre, año, periodo** y **fecha de inicio y fin del módulo**. El estado se calcula solo (Programado, En curso, Por finalizar a 7 días o menos, Finalizado). El **Panel** muestra la distribución de docentes por programa, sede, oferta y periodo, los módulos en curso, la carga simultánea por docente y los docentes sin vinculación; **Alertas** lista los módulos por finalizar. Migración: `supabase/migracion_vinculacion_docentes.sql`.


## Módulo de práctica (a cargo de la Docente de práctica)
La docente de práctica es la única que registra (coordinación y finanzas solo consultan). En **Registro por estudiante** diligencia, por programa y estudiante: modalidad (Reconocimiento De Saberes, Contrato De Práctica Laboral, Convenio De Aprendizaje, Proyecto De Práctica), hoja de vida e inducción, convenio, entrevista con la empresa, vinculación, carta de presentación, ARL (solicitud, inicio y fin) y los cinco seguimientos. El **Panel de práctica** resume el avance por programa y modalidad. La ARL ahora se guarda en el registro del estudiante. Migración: `supabase/migracion_practica_docente.sql`.

## Rol «Jefe de la Unidad» (solo consulta)
Ve todos los paneles y reportes de Coordinación, Coordinación administrativa y financiera, Docentes y Docente de práctica, pero no puede crear, modificar ni borrar nada: la interfaz no muestra formularios ni acciones de escritura y la base de datos solo le concede lectura. Se crea en dos pasos de SQL: `migracion_jefe_1_rol.sql` y, ya ejecutado ese, `migracion_jefe_2_permisos.sql`. Luego el administrador asigna el rol en «Usuarios y roles».

## Coordinador administrativo y financiero (según la matriz de requerimientos)

Ejecutar `supabase/migracion_financiero.sql` (después de las migraciones de práctica y de jefe) y reemplazar `app.js`.

Cada reporte se puede **ver en pantalla**, **exportar a Excel (.xlsx real, una hoja por tabla)** y **a PDF**, y se filtra por programa, periodo, sede y oferta.

| Matriz | Vista del menú |
|---|---|
| Avance por programa (cupos, matriculados, activos, retirados, graduados) | Avance por programa |
| Horas programadas vs dictadas (programa, módulo, grupo, proyecto) | Horas programadas vs dictadas |
| Estado de la práctica (tipo, contrato, empresa o proyecto) | Estado de la práctica |
| Metas: matrícula, permanencia, deserción, certificación | Tablero de metas |
| Egresados y empleabilidad | Egresados y empleabilidad |
| Comparativo histórico | Comparativo histórico |
| Presupuesto vs ejecutado, egreso hora PS vs cátedra | Presupuesto y finanzas › Presupuesto |
| REQ-019 costos | Presupuesto y finanzas › Costos |
| REQ-020 recaudo y cartera | Presupuesto y finanzas › Recaudo y cartera |
| Becas, subsidios y descuentos | Becas, subsidios y descuentos |
| REQ-022 honorarios | Presupuesto y finanzas › Honorarios |
| Impacto de deserción y ausencias | Impacto de la deserción |
| REQ-024 alertas | Presupuesto y finanzas › Alertas (y en el Panel) |
| REQ-025 rendición de cuentas | Presupuesto y finanzas › Rendición de cuentas |

Nota: el filtro «Periodo» usa el mismo texto del periodo del estudiante (por ejemplo `UPB 26`); usa esa misma etiqueta al registrar presupuesto, horas, costos y metas.
