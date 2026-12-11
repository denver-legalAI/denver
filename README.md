<p align="center"><img src="assets/logo.svg" width="120" alt="DENVER"></p>

# DENVER Legal AI

### *You can see everything. Miss nothing.*

El sistema operativo del despacho: todo lo que vive un asunto legal en un solo lugar, con memoria de cada asunto.

> Proyecto para el **Legal AI Hackathon by Lawgic** (Guadalajara, 11 de diciembre de 2026).

**▶ App en línea: https://denver-legalai.github.io/denver/** (se abre en el navegador y también se instala como app en escritorio o celular).

- **Despacho real (nube):** abogados y clientes entran con Google o con el usuario y contraseña que da el despacho.
- **Sin cuenta:** en esa misma pantalla, el botón **«Probar DENVER sin cuenta»** abre la demo con datos ficticios (o directo: https://denver-legalai.github.io/denver/?demo). Abogado `abogado@demo.mx`, PIN `2026` · cliente: folio `NL-2026-001`, código `482915`.

**El problema.** En un despacho mexicano la información de cada asunto vive repartida en correos, WhatsApp, carpetas, la cabeza del abogado y una agenda de papel. De ahí salen tres dolores diarios:

1. **Términos que se escapan.** Computar días hábiles con inhábiles, vacaciones judiciales y "surte efectos" se hace a mano, y un término vencido es responsabilidad profesional.
2. **Rehacer el contexto.** Cada vez que hay que redactar, investigar jurisprudencia o explicarle algo al cliente, el abogado vuelve a leer todo el expediente.
3. **Clientes a ciegas.** El cliente llama para preguntar "¿cómo va mi asunto?" y el abogado interrumpe su trabajo para contestar.

**La solución.** DENVER es un núcleo único para el despacho, con **memoria de cada asunto**, que acompaña el caso de punta a punta y tiene **dos accesos separados**: uno para el abogado y otro para el cliente.

## Funcionalidades

| Módulo | Qué hace | IA |
|---|---|---|
| **Recepción y onboarding** | Se captura el relato del cliente tal como lo cuenta. La IA determina la materia, la vía procesal, la prioridad, los hechos, los plazos críticos con su fundamento, la estrategia preliminar, los documentos a solicitar y las preguntas pendientes. El abogado revisa y crea el expediente. | Salida estructurada (JSON Schema) |
| **Expediente vivo: memoria** | Una memoria del asunto que se actualiza sola con cada documento analizado. Todo lo que hace la IA dentro del asunto parte de esta memoria. | Contexto con *prompt caching* |
| **Línea de tiempo** | Eventos pasados, la línea de HOY, audiencias futuras y vencimientos. Cada evento se puede mostrar u ocultar al cliente. | Los eventos salen de los documentos |
| **Diagramas** | Mapa de partes y relaciones, ruta procesal y árbol de estrategia, dibujados con Mermaid. | Genera el diagrama |
| **Análisis de documentos** | Se sube un PDF, una foto del acuerdo o un texto. La IA extrae fechas, términos y riesgos, agrega eventos y plazos al expediente, reescribe la memoria y prepara una explicación sencilla para el cliente. | PDF e imágenes nativos |
| **Expedientes** | Tablero gráfico de todos los expedientes: KPIs, dona por etapa procesal, barras por materia y carga por abogado, y una **línea de tiempo multi-expediente** (eventos, reuniones y vencimientos con semáforo, contra la línea de HOY). Al seleccionar uno se ve su línea de tiempo detallada. Se redibuja **en vivo** con cada cambio. | — |
| **Clientes** | Directorio que agrupa los asuntos por cliente: contacto, RFC, mensajes sin leer, documentos faltantes, honorarios aceptados, **historial del cliente en el tiempo** (todos sus asuntos en una sola línea), próximas fechas y cotizaciones. Editar el contacto actualiza todos sus asuntos. | — |
| **Cotizaciones** | Propuestas de honorarios con conceptos, esquema (por evento, por etapa, iguala, por hora, mixto con cuota litis), **IVA 16 % y retenciones** para persona moral (ISR 10 % y 2/3 del IVA) calculados mientras escribes. **✦ Proponer con IA** arma alcance, etapas y montos sugeridos a partir del asunto. Folio COT-AAAA-NNN, PDF, embudo y tasa de cierre. Al enviarla se publica en el portal y **el cliente la acepta desde ahí**; el despacho lo ve al instante. | Salida estructurada |
| **Términos** | Motor **determinista** de cómputo de días hábiles y naturales, **meses y años** (LFT 518, LGTOC 165) y plazos **hacia atrás** (anunciar pruebas N días antes de la audiencia, LA art. 119), con calendarios (Ley de Amparo art. 19 + vacaciones del PJF, CFF art. 12, LFT art. 74 y Jalisco), "surte efectos", inhábiles adicionales, validación de fechas, semáforo y exportación **.ics** con alarmas. | La IA identifica el plazo; el código hace la aritmética |
| **Redacción** | Demandas, amparos, denuncias, promociones, recursos, alegatos y cartas al cliente, escritos con la memoria del asunto. Los datos faltantes quedan como `[DATO POR COMPLETAR]` y no se inventan. Exporta a Word o PDF. | Streaming |
| **Jurisprudencia** | Investigación con **búsqueda web en vivo** en el SJF, la SCJN, la Cámara de Diputados y el DOF: rubro, registro digital, época, enlace y cómo usar cada criterio. Las fuentes quedan listadas. | Herramienta `web_search` de Claude |
| **Monitoreo programado** | Cada asunto puede tener monitoreo semanal de jurisprudencia: al entrar al sistema se actualizan en segundo plano las investigaciones con más de 7 días. | Automático |
| **Asistente del asunto** | Chat de asociado senior con la memoria completa del expediente y búsqueda web opcional. | Streaming |
| **Revisión de cartera** | Semáforo de todos los asuntos con diagnóstico y siguientes pasos, como lo haría un socio director. | Salida estructurada |
| **Portal del cliente** | El cliente entra con folio y código. Ve la etapa, el historial, los documentos y las fechas que el abogado decidió compartir. Puede enviar documentos, mandar mensajes, ver sus reuniones con su liga de Meet o Zoom y solicitar una cita. | IA con contexto filtrado |
| **👽 Swift, el agente** | La mascota del chat: un alien rosa y morado animado que flota, parpadea, saluda y muestra sus "pensamientos" en burbujas mientras trabaja. Chat flotante en todas las pantallas para el abogado y para el cliente, con tono cercano. Resuelve dudas frecuentes (plazos, amparo, suspensión, SAT, laboral, pagarés), consulta asuntos, calcula términos y **agenda reuniones en Google Calendar con liga de Meet** (o con la sala de Zoom del despacho). También lista y cancela reuniones y envía vencimientos al calendario. Para el cliente: explica su asunto, le dice qué documentos faltan y registra solicitudes de reunión. | *Tool use* con herramientas propias |
| **Google Workspace** | **Inicio de sesión con Google** para abogados y clientes. **Calendar + Meet** para citas y vencimientos (con alertas 3 días y 1 día antes). **Drive** con una carpeta por expediente que se **monitorea** cada 5 minutos: lo nuevo aparece en Documentos para analizarse con IA. **Docs**: cada escrito se guarda como Documento de Google. **Sheets**: control de expedientes del despacho. | OAuth 2.0 (Google Identity Services) |
| **Zoom** | Para quien no usa Meet: la reunión se agenda con la sala de Zoom del despacho y la liga llega en la invitación de Calendar. | — |

## Separación de accesos

- **Abogado:** cuenta del despacho; ve todo.
- **Cliente:** entra con **Google** (su correo registrado en el asunto) o con folio y código de 6 dígitos que se puede regenerar. Solo entra a su asunto.
- Swift tiene herramientas distintas según el rol: el del cliente solo puede leer su información visible y pedir reuniones.
- Cada evento, documento y término tiene un interruptor **👁 Visible al cliente / 🔒 Solo despacho**.
- La memoria, la estrategia, los escritos y la investigación **nunca** se muestran al cliente, y la IA del portal no los recibe.

## Cómo usé la IA

- **Modelo:** Claude Opus 5.5 (`claude-opus-5-5`) con el SDK oficial `@anthropic-ai/sdk`, *adaptive thinking* y `effort` ajustado por tarea (`low` para chat y diagramas, `medium` para análisis, `high` para redacción).
- **Salidas estructuradas** (`output_config.format` con JSON Schema estricto) en la recepción, el análisis de documentos, los diagramas y la revisión de cartera, para que la IA alimente el expediente de forma confiable.
- **Búsqueda web del servidor** (`web_search_20260318`) para la jurisprudencia, con manejo de `pause_turn` y extracción de fuentes.
- **Documentos nativos:** los PDF y las imágenes se mandan directamente al modelo.
- **Prompt caching** de la memoria del expediente para abaratar las consultas repetidas.
- **Agente con tool use** (Swift): un bucle de herramientas propias con `eager_input_streaming`, ejecutadas en el navegador contra los datos del despacho y las APIs de Google. Las herramientas del abogado y las del cliente están separadas.
- **Fallbacks del servidor** (`fallbacks: "default"`) para no perder la respuesta si el modelo declina.
- **Barandales jurídicos en el prompt:** no inventar tesis ni datos, marcar `[VERIFICAR]` y citar el fundamento.
- **Lo que la IA no hace:** el cómputo de términos es código determinista y auditable. La IA identifica el plazo y su fundamento; el calendario lo cuenta el motor.
- El desarrollo se hizo con **Claude Code** como copiloto de programación.

## Cómo correrlo

Es una app web estática, sin backend ni instalación.

```bash
git clone https://github.com/denver-legalAI/denver.git
cd denver
python3 -m http.server 8765
# abre http://localhost:8765/?demo
```

O usa la versión publicada: **https://denver-legalai.github.io/denver/?demo**

1. Entra como **abogado**: `abogado@demo.mx`, PIN `2026`.
2. En **⚙ Ajustes** pega tu API key de Claude (console.anthropic.com → API Keys). Se guarda **solo en tu navegador** y se envía directo a `api.anthropic.com`.
3. Prueba la **Recepción de asunto** con el botón "Usar relato de ejemplo".
4. Entra como **cliente**: folio `NL-2026-001`, código `482915`.
5. Abre **Swift** 👽 (abajo a la derecha) y pídele: *"Agenda una reunión por Meet con el cliente de NL-2026-001 mañana a las 10:00"*.

### Conectar Google (opcional)

1. En [console.cloud.google.com](https://console.cloud.google.com) crea un proyecto y habilita **Google Calendar API, Google Drive API, Google Sheets API y Google Docs API**.
2. Configura la pantalla de consentimiento (Externo) y agrega tus correos como usuarios de prueba.
3. Crea un **ID de cliente OAuth → Aplicación web** con estos orígenes autorizados: `http://localhost:8765` y la URL de GitHub Pages.
4. Pega el ID de cliente en **⚙ Ajustes**. Opcionalmente, agrega ahí el enlace de tu sala personal de Zoom.

Permisos que se piden: `calendar.events`, `drive.file` (solo los archivos que crea DENVER) y `drive.readonly` (leer lo que subas a las carpetas de los expedientes). El cliente solo comparte su perfil.

## Arquitectura

```
index.html
css/app.css
js/
  main.js        router, login con dos roles (y Google), ajustes, monitoreo programado
  brand.js       logo (carita de pomerania) e identidad
  swift-avatar.js mascota alien de Swift (SVG animado con CSS)
  swift.js       agente Swift: FAQ, herramientas por rol, interfaz flotante
  google.js      Google Identity Services + Calendar/Meet, Drive, Docs y Sheets (REST)
  agenda.js      reuniones (Meet/Zoom/presencial), carpetas y monitoreo de Drive, Docs y Sheets
  store.js       modelo de datos, persistencia y datos demo (ficticios)
  ai.js          capa de IA: prompts, esquemas, streaming, búsqueda web, memoria
  plazos.js      motor de cómputo de términos y exportación .ics
  charts.js      gráficas SVG propias (dona, barras, línea de tiempo multi-expediente), sin librerías
  ui.js          utilidades (markdown seguro, modales, exportación a Word)
  views/
    despacho.js  dashboard, asuntos, recepción, investigación, términos
    asunto.js    expediente: memoria, línea de tiempo, diagramas, documentos, términos, redacción, jurisprudencia, asistente, portal
    portal.js    portal del cliente
    agenda.js    agenda y reuniones
    expedientes.js  tablero gráfico de expedientes
    clientes.js  directorio y ficha de cliente
    cotizaciones.js cotizaciones, cálculo fiscal y aceptación desde el portal
```

**Tiempo real:** cada guardado emite un evento `db-cambio` y las pestañas abiertas se sincronizan con el evento `storage` del navegador. Por ejemplo, si el cliente acepta una cotización en su portal, la vista del despacho se actualiza sin recargar. En producción esto sería un canal en vivo del backend.

## Limitaciones del prototipo y siguientes pasos

- Los datos viven en el `localStorage` del navegador. En producción irían en un backend con autenticación real (2FA), cifrado, bitácora de accesos y la API key en el servidor.
- Los calendarios de días inhábiles son aproximados: cada órgano publica el suyo. Hay que integrar los calendarios oficiales del CJF, el TFJA y los poderes judiciales locales.
- La integración con Zoom usa la sala personal del despacho. Con un backend se puede usar la API de Zoom para crear reuniones únicas.
- Siguientes pasos: integración con boletines y listas de acuerdos para notificaciones automáticas, firma electrónica (e.firma) y notificaciones por WhatsApp o correo.

> ⚠️ Herramienta de apoyo. Todo lo que genera la IA debe revisarlo un abogado, y cada tesis debe verificarse en el Semanario Judicial de la Federación antes de citarse. Los datos de demostración son ficticios.
