#include <obs-module.h>
#include <obs-frontend-api.h>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

#include <QAction>
#include <QCheckBox>
#include <QComboBox>
#include <QDialog>
#include <QDir>
#include <QFileInfo>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeyEvent>
#include <QLabel>
#include <QLineEdit>
#include <QMainWindow>
#include <QNetworkAccessManager>
#include <QNetworkProxy>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QPlainTextEdit>
#include <QPointer>
#include <QProcess>
#include <QPushButton>
#include <QSettings>
#include <QSpinBox>
#include <QStringList>
#include <QTextEdit>
#include <QTimer>
#include <QUrl>
#include <QVBoxLayout>
#include <QWidget>

#include <functional>

OBS_DECLARE_MODULE()

MODULE_EXPORT const char *obs_module_name()
{
	return "Agent IA OBS";
}

namespace {

constexpr auto kDockId = "agent-ia-obs-dock";
const QString kOrigin = QStringLiteral("http://127.0.0.1:47832");

class PromptEdit final : public QPlainTextEdit {
public:
	using QPlainTextEdit::QPlainTextEdit;
	std::function<void()> submit;

protected:
	void keyPressEvent(QKeyEvent *event) override
	{
		const auto key = event->key();
		if ((key == Qt::Key_Return || key == Qt::Key_Enter) &&
		    (event->modifiers() & ~Qt::KeypadModifier) == Qt::NoModifier) {
			event->accept();
			if (!event->isAutoRepeat() && submit)
				submit();
			return;
		}
		QPlainTextEdit::keyPressEvent(event);
	}
};

QString findInstallDir()
{
#ifdef _WIN32
	QSettings reg(QStringLiteral("HKEY_LOCAL_MACHINE\\Software\\AgentIAOBS"), QSettings::NativeFormat);
	const QString regPath = reg.value(QStringLiteral("InstallDir")).toString().trimmed();
	if (!regPath.isEmpty() && QFileInfo::exists(regPath + QStringLiteral("/dist/src/server/index.js")))
		return regPath;

	const QString programFiles = qEnvironmentVariable("ProgramFiles");
	if (!programFiles.isEmpty()) {
		const QString fallback = programFiles + QStringLiteral("/Agent IA OBS");
		if (QFileInfo::exists(fallback + QStringLiteral("/dist/src/server/index.js")))
			return fallback;
	}
#endif
	const QString envDir = qEnvironmentVariable("AGENT_IA_OBS_DIR").trimmed();
	if (!envDir.isEmpty() && QFileInfo::exists(envDir + QStringLiteral("/dist/src/server/index.js")))
		return envDir;

	return QString();
}

QString formatActionLine(const QJsonObject &action)
{
	const QString kind = action.value(QStringLiteral("kind")).toString();
	const QString scene = action.value(QStringLiteral("scene")).toString();
	const QString source = action.value(QStringLiteral("source")).toString();

	if (kind == QLatin1String("create_scene"))
		return QStringLiteral("create_scene -> \"%1\"").arg(scene);
	if (kind == QLatin1String("set_preview_scene"))
		return QStringLiteral("set_preview_scene -> \"%1\"").arg(scene);
	if (kind == QLatin1String("set_program_scene"))
		return QStringLiteral("set_program_scene -> \"%1\"").arg(scene);
	if (kind == QLatin1String("upsert_graphic"))
		return QStringLiteral("upsert_graphic -> \"%1\" en \"%2\"").arg(action.value(QStringLiteral("graphicId")).toString(), scene);
	if (kind == QLatin1String("set_bitrate"))
		return QStringLiteral("set_bitrate -> video=%1 kbps, audio=%2 kbps").arg(
			action.value(QStringLiteral("videoBitrateKbps")).toVariant().toString(),
			action.value(QStringLiteral("audioBitrateKbps")).toVariant().toString());
	if (kind == QLatin1String("set_profile"))
		return QStringLiteral("set_profile -> \"%1\"").arg(action.value(QStringLiteral("profileName")).toString());
	if (kind == QLatin1String("set_scene_collection"))
		return QStringLiteral("set_scene_collection -> \"%1\"").arg(action.value(QStringLiteral("collectionName")).toString());
	if (kind == QLatin1String("set_transition"))
		return QStringLiteral("set_transition -> \"%1\"").arg(action.value(QStringLiteral("transitionName")).toString());
	if (kind == QLatin1String("create_input"))
		return QStringLiteral("create_input -> \"%1\" (%2) en \"%3\"").arg(
			source,
			action.value(QStringLiteral("inputKind")).toString(),
			scene);
	if (kind == QLatin1String("upsert_tracker"))
		return QStringLiteral("upsert_tracker -> \"%1\" (%2) en \"%3\"").arg(
			action.value(QStringLiteral("trackerId")).toString(),
			action.value(QStringLiteral("type")).toString(),
			scene);
	if (kind == QLatin1String("update_tracker"))
		return QStringLiteral("update_tracker -> \"%1\"").arg(action.value(QStringLiteral("trackerId")).toString());
	if (kind == QLatin1String("upsert_filter"))
		return QStringLiteral("upsert_filter -> \"%1\" (%2) en \"%3\"").arg(
			action.value(QStringLiteral("filterName")).toString(),
			action.value(QStringLiteral("filterKind")).toString(),
			source);
	if (kind == QLatin1String("set_filter_enabled"))
		return QStringLiteral("set_filter_enabled -> \"%1\" en \"%2\" = %3").arg(
			action.value(QStringLiteral("filterName")).toString(),
			source,
			action.value(QStringLiteral("enabled")).toBool() ? QStringLiteral("true") : QStringLiteral("false"));
	if (kind == QLatin1String("remove_filter"))
		return QStringLiteral("remove_filter -> \"%1\" de \"%2\"").arg(
			action.value(QStringLiteral("filterName")).toString(),
			source);
	if (!scene.isEmpty() && !source.isEmpty())
		return QStringLiteral("%1 -> \"%2\" en \"%3\"").arg(kind, source, scene);
	if (!source.isEmpty())
		return QStringLiteral("%1 -> \"%2\"").arg(kind, source);
	return kind;
}

class AgentDockWidget final : public QWidget {
public:
	explicit AgentDockWidget(QWidget *parent = nullptr) : QWidget(parent)
	{
		net_.setProxy(QNetworkProxy::NoProxy);
		buildUi();
		ensureBackendRunning();
		QTimer::singleShot(800, this, [this] { refreshHealth(); });
	}

	~AgentDockWidget() override
	{
		if (backendProcess_ && backendProcess_->state() != QProcess::NotRunning) {
			backendProcess_->terminate();
			if (!backendProcess_->waitForFinished(1500))
				backendProcess_->kill();
		}
	}

	void showSettings()
	{
		getJson(QStringLiteral("/api/config"), [this](const QJsonObject &cfg, const QString &err) {
			if (!err.isEmpty()) {
				appendLine(QStringLiteral("Error"), QStringLiteral("No se pudo leer la configuracion: %1").arg(err));
				return;
			}

			auto *dialog = new QDialog(this);
			dialog->setAttribute(Qt::WA_DeleteOnClose);
			dialog->setWindowTitle(QStringLiteral("Agent IA OBS: conexion"));
			dialog->setMinimumWidth(420);

			auto *layout = new QVBoxLayout(dialog);
			auto *form = new QFormLayout();

			const auto obsObj = cfg.value(QStringLiteral("obs")).toObject();
			const auto ocObj = cfg.value(QStringLiteral("opencode")).toObject();
			const auto oaiObj = cfg.value(QStringLiteral("openaiCompat")).toObject();
			const auto agObj = cfg.value(QStringLiteral("antigravity")).toObject();

			auto *obsHost = new QLineEdit(obsObj.value(QStringLiteral("host")).toString(QStringLiteral("127.0.0.1")), dialog);
			auto *obsPort = new QSpinBox(dialog);
			obsPort->setRange(1, 65535);
			obsPort->setValue(obsObj.value(QStringLiteral("port")).toInt(4455));
			auto *obsPass = new QLineEdit(obsObj.value(QStringLiteral("password")).toString(), dialog);
			obsPass->setEchoMode(QLineEdit::Password);

			const QString storedOcBinary = ocObj.value(QStringLiteral("binary")).toString().trimmed();
			auto *ocBinary = new QLineEdit(
				storedOcBinary.compare(QStringLiteral("opencode"), Qt::CaseInsensitive) == 0 ||
						storedOcBinary.compare(QStringLiteral("opencode.exe"), Qt::CaseInsensitive) == 0
					? QString()
					: storedOcBinary,
				dialog);
			ocBinary->setPlaceholderText(QStringLiteral("Automatico (PATH u OpenCode Desktop)"));
			auto *ocAttach = new QLineEdit(ocObj.value(QStringLiteral("attachUrl")).toString(), dialog);
			ocAttach->setPlaceholderText(QStringLiteral("Opcional (dejar vacio en OpenCode Desktop v2+)"));
			auto *ocModel = new QLineEdit(ocObj.value(QStringLiteral("model")).toString(), dialog);
			ocModel->setPlaceholderText(QStringLiteral("provider/model"));

			auto *oaiUrl = new QLineEdit(oaiObj.value(QStringLiteral("baseUrl")).toString(), dialog);
			auto *oaiModel = new QLineEdit(oaiObj.value(QStringLiteral("model")).toString(), dialog);
			auto *oaiKey = new QLineEdit(oaiObj.value(QStringLiteral("apiKey")).toString(), dialog);
			oaiKey->setEchoMode(QLineEdit::Password);

			auto *agAddr = new QLineEdit(agObj.value(QStringLiteral("lsAddress")).toString(), dialog);
			auto *agToken = new QLineEdit(agObj.value(QStringLiteral("csrfToken")).toString(), dialog);
			agToken->setEchoMode(QLineEdit::Password);

			form->addRow(QStringLiteral("OBS WebSocket Host:"), obsHost);
			form->addRow(QStringLiteral("OBS WebSocket Puerto:"), obsPort);
			form->addRow(QStringLiteral("OBS WebSocket Contrasena:"), obsPass);
			form->addRow(QStringLiteral("OpenCode Binario (opcional):"), ocBinary);
			form->addRow(QStringLiteral("OpenCode Server URL (vacio en v2+):"), ocAttach);
			form->addRow(QStringLiteral("OpenCode Modelo:"), ocModel);
			form->addRow(QStringLiteral("OpenAI/Ollama URL:"), oaiUrl);
			form->addRow(QStringLiteral("OpenAI/Ollama Modelo:"), oaiModel);
			form->addRow(QStringLiteral("OpenAI API Key:"), oaiKey);
			form->addRow(QStringLiteral("Antigravity LS Address:"), agAddr);
			form->addRow(QStringLiteral("Antigravity CSRF Token:"), agToken);

			layout->addLayout(form);

			auto *note = new QLabel(
				QStringLiteral("Antigravity y OpenCode tambien pueden controlar OBS directamente mediante el servidor MCP (dist/src/mcp/server.js)."),
				dialog);
			note->setWordWrap(true);
			layout->addWidget(note);

			auto *btnRow = new QHBoxLayout();
			auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar"), dialog);
			auto *saveBtn = new QPushButton(QStringLiteral("Guardar"), dialog);
			saveBtn->setDefault(true);
			btnRow->addStretch();
			btnRow->addWidget(cancelBtn);
			btnRow->addWidget(saveBtn);
			layout->addLayout(btnRow);

			QObject::connect(cancelBtn, &QPushButton::clicked, dialog, &QDialog::reject);
			QObject::connect(saveBtn, &QPushButton::clicked, dialog, [this, dialog, obsHost, obsPort, obsPass, ocBinary, ocAttach, ocModel, oaiUrl, oaiModel, oaiKey, agAddr, agToken] {
				QJsonObject payload{
					{QStringLiteral("provider"), providerCombo_->currentData().toString()},
					{QStringLiteral("obs"), QJsonObject{
						{QStringLiteral("host"), obsHost->text().trimmed()},
						{QStringLiteral("port"), obsPort->value()},
						{QStringLiteral("password"), obsPass->text()}
					}},
					{QStringLiteral("opencode"), QJsonObject{
						{QStringLiteral("binary"), ocBinary->text().trimmed()},
						{QStringLiteral("attachUrl"), ocAttach->text().trimmed()},
						{QStringLiteral("model"), ocModel->text().trimmed()}
					}},
					{QStringLiteral("openaiCompat"), QJsonObject{
						{QStringLiteral("baseUrl"), oaiUrl->text().trimmed()},
						{QStringLiteral("model"), oaiModel->text().trimmed()},
						{QStringLiteral("apiKey"), oaiKey->text()}
					}},
					{QStringLiteral("antigravity"), QJsonObject{
						{QStringLiteral("lsAddress"), agAddr->text().trimmed()},
						{QStringLiteral("csrfToken"), agToken->text()}
					}}
				};

				postJson(QStringLiteral("/api/config"), payload, [this, dialog](const QJsonObject &, const QString &saveErr) {
					if (!saveErr.isEmpty()) {
						appendLine(QStringLiteral("Error"), saveErr);
						return;
					}
					appendLine(QStringLiteral("Sistema"), QStringLiteral("Ajustes guardados."));
					refreshHealth();
					dialog->accept();
				});
			});

			dialog->exec();
		});
	}

private:
	QNetworkAccessManager net_;
	QPointer<QProcess> backendProcess_;

	QLabel *statusLabel_ = nullptr;
	QComboBox *providerCombo_ = nullptr;
	QCheckBox *includePreviewCheck_ = nullptr;
	QTextEdit *transcript_ = nullptr;

	QWidget *proposalBox_ = nullptr;
	QLabel *proposalLabel_ = nullptr;
	QCheckBox *allowProgramCheck_ = nullptr;
	QPushButton *applyBtn_ = nullptr;
	QPushButton *discardBtn_ = nullptr;

	PromptEdit *promptEdit_ = nullptr;
	QPushButton *sendBtn_ = nullptr;
	QPushButton *refreshBtn_ = nullptr;
	QPushButton *settingsBtn_ = nullptr;

	QJsonArray pendingActions_;
	QJsonArray history_;
	QString activeSessionId_;
	bool busy_ = false;

	void buildUi()
	{
		auto *root = new QVBoxLayout(this);
		root->setContentsMargins(8, 8, 8, 8);
		root->setSpacing(6);

		auto *topRow = new QHBoxLayout();
		statusLabel_ = new QLabel(QStringLiteral("Comprobando backend..."), this);
		statusLabel_->setWordWrap(true);
		refreshBtn_ = new QPushButton(QStringLiteral("Actualizar"), this);
		settingsBtn_ = new QPushButton(QStringLiteral("Ajustes"), this);
		topRow->addWidget(statusLabel_, 1);
		topRow->addWidget(refreshBtn_);
		topRow->addWidget(settingsBtn_);
		root->addLayout(topRow);

		auto *providerRow = new QHBoxLayout();
		auto *agentLabel = new QLabel(QStringLiteral("Agente:"), this);
		providerCombo_ = new QComboBox(this);
		providerCombo_->addItem(QStringLiteral("OpenCode"), QStringLiteral("opencode"));
		providerCombo_->addItem(QStringLiteral("Antigravity"), QStringLiteral("antigravity"));
		providerCombo_->addItem(QStringLiteral("OpenAI-Compat / Ollama"), QStringLiteral("openai-compat"));
		includePreviewCheck_ = new QCheckBox(QStringLiteral("Adjuntar Previo"), this);
		providerRow->addWidget(agentLabel);
		providerRow->addWidget(providerCombo_, 1);
		providerRow->addWidget(includePreviewCheck_);
		root->addLayout(providerRow);

		transcript_ = new QTextEdit(this);
		transcript_->setReadOnly(true);
		transcript_->setPlaceholderText(QStringLiteral("Pide crear escenas, ajustar audio, revisar Previo o generar grafismos animados..."));
		root->addWidget(transcript_, 1);

		proposalBox_ = new QWidget(this);
		proposalBox_->setVisible(false);
		auto *propLayout = new QVBoxLayout(proposalBox_);
		propLayout->setContentsMargins(6, 6, 6, 6);
		proposalLabel_ = new QLabel(proposalBox_);
		proposalLabel_->setWordWrap(true);
		allowProgramCheck_ = new QCheckBox(QStringLiteral("Autorizar cambios sobre la escena en Programa"), proposalBox_);
		allowProgramCheck_->setVisible(false);

		auto *propBtns = new QHBoxLayout();
		applyBtn_ = new QPushButton(QStringLiteral("Aplicar en OBS"), proposalBox_);
		discardBtn_ = new QPushButton(QStringLiteral("Descartar"), proposalBox_);
		propBtns->addWidget(applyBtn_);
		propBtns->addWidget(discardBtn_);
		propBtns->addStretch();

		propLayout->addWidget(proposalLabel_);
		propLayout->addWidget(allowProgramCheck_);
		propLayout->addLayout(propBtns);
		root->addWidget(proposalBox_);

		auto *inputRow = new QHBoxLayout();
		promptEdit_ = new PromptEdit(this);
		promptEdit_->setPlaceholderText(QStringLiteral("Escribe una orden para OBS..."));
		promptEdit_->setMaximumHeight(72);
		sendBtn_ = new QPushButton(QStringLiteral("Enviar"), this);
		inputRow->addWidget(promptEdit_, 1);
		inputRow->addWidget(sendBtn_);
		root->addLayout(inputRow);

		promptEdit_->submit = [this] { submitPrompt(); };
		QObject::connect(sendBtn_, &QPushButton::clicked, this, [this] { submitPrompt(); });
		QObject::connect(refreshBtn_, &QPushButton::clicked, this, [this] { refreshHealth(); });
		QObject::connect(settingsBtn_, &QPushButton::clicked, this, [this] { showSettings(); });
		QObject::connect(applyBtn_, &QPushButton::clicked, this, [this] { applyPending(); });
		QObject::connect(discardBtn_, &QPushButton::clicked, this, [this] { clearProposal(); });
	}

	void ensureBackendRunning()
	{
		getJson(QStringLiteral("/api/health"), [this](const QJsonObject &, const QString &err) {
			if (err.isEmpty())
				return;

			const QString dir = findInstallDir();
			if (dir.isEmpty()) {
				statusLabel_->setText(QStringLiteral("Inicia Agent IA OBS (start-windows.cmd) o instala el paquete completo."));
				return;
			}

			if (backendProcess_ && backendProcess_->state() != QProcess::NotRunning)
				return;

			backendProcess_ = new QProcess(this);
			backendProcess_->setWorkingDirectory(dir);
			const QString bundledNode = dir + QStringLiteral("/runtime/node.exe");
			const QString program = QFileInfo::exists(bundledNode) ? bundledNode : QStringLiteral("node");
			const QString script = dir + QStringLiteral("/dist/src/server/index.js");

#ifdef _WIN32
			backendProcess_->setCreateProcessArgumentsModifier([](QProcess::CreateProcessArguments *args) {
				args->flags |= CREATE_NO_WINDOW;
			});
#endif
			backendProcess_->start(program, {script});
			QTimer::singleShot(1400, this, [this] { refreshHealth(); });
		});
	}

	void setBusy(bool busy)
	{
		busy_ = busy;
		sendBtn_->setEnabled(!busy);
		applyBtn_->setEnabled(!busy);
		refreshBtn_->setEnabled(!busy);
	}

	void appendLine(const QString &who, const QString &text)
	{
		transcript_->append(QStringLiteral("<b>%1:</b> %2").arg(who.toHtmlEscaped(), text.toHtmlEscaped()));
	}

	void clearProposal()
	{
		pendingActions_ = QJsonArray();
		proposalBox_->setVisible(false);
		allowProgramCheck_->setChecked(false);
		allowProgramCheck_->setVisible(false);
	}

	void refreshHealth()
	{
		getJson(QStringLiteral("/api/health"), [this](const QJsonObject &data, const QString &err) {
			if (!err.isEmpty()) {
				statusLabel_->setText(QStringLiteral("Backend no responde: %1").arg(err));
				return;
			}
			const auto obs = data.value(QStringLiteral("obs")).toObject();
			const bool connected = obs.value(QStringLiteral("connected")).toBool(false);
			if (connected) {
				const QString prog = obs.value(QStringLiteral("program")).toString();
				const QString prev = obs.value(QStringLiteral("preview")).toString();
				statusLabel_->setText(
					prev.isEmpty()
						? QStringLiteral("OBS conectado | Programa: %1").arg(prog)
						: QStringLiteral("OBS conectado | Previo: %1 | Programa: %2").arg(prev, prog));
			} else {
				statusLabel_->setText(QStringLiteral("OBS desconectado: %1").arg(obs.value(QStringLiteral("detail")).toString()));
			}
		});
	}

	void submitPrompt()
	{
		if (busy_)
			return;
		const QString prompt = promptEdit_->toPlainText().trimmed();
		if (prompt.isEmpty())
			return;

		promptEdit_->clear();
		appendLine(QStringLiteral("Operador"), prompt);
		setBusy(true);
		statusLabel_->setText(QStringLiteral("Consultando al agente..."));

		QJsonObject payload{
			{QStringLiteral("prompt"), prompt},
			{QStringLiteral("provider"), providerCombo_->currentData().toString()},
			{QStringLiteral("includePreview"), includePreviewCheck_->isChecked()},
			{QStringLiteral("history"), history_}
		};
		if (!activeSessionId_.isEmpty())
			payload.insert(QStringLiteral("sessionId"), activeSessionId_);

		postJson(QStringLiteral("/api/chat"), payload, [this, prompt](const QJsonObject &res, const QString &err) {
			setBusy(false);
			if (!err.isEmpty()) {
				appendLine(QStringLiteral("Error"), err);
				refreshHealth();
				return;
			}

			if (res.contains(QStringLiteral("sessionId")))
				activeSessionId_ = res.value(QStringLiteral("sessionId")).toString();

			const QString message = res.value(QStringLiteral("message")).toString();
			appendLine(providerCombo_->currentText(), message);

			history_.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("content"), prompt}});
			history_.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("assistant")}, {QStringLiteral("content"), message}});
			while (history_.size() > 12)
				history_.removeFirst();

			const auto actions = res.value(QStringLiteral("actions")).toArray();
			const auto validation = res.value(QStringLiteral("validation")).toObject();
			if (actions.isEmpty()) {
				clearProposal();
			} else {
				pendingActions_ = actions;
				QStringList lines;
				for (int i = 0; i < actions.size(); ++i)
					lines.append(QStringLiteral("%1. %2").arg(i + 1).arg(formatActionLine(actions[i].toObject())));

				const auto errs = validation.value(QStringLiteral("errors")).toArray();
				if (!errs.isEmpty()) {
					lines.append(QStringLiteral(""));
					for (const auto &e : errs)
						lines.append(QStringLiteral("Aviso: %1").arg(e.toString()));
				}
				proposalLabel_->setText(lines.join(QStringLiteral("\n")));
				allowProgramCheck_->setVisible(validation.value(QStringLiteral("requiresProgramOverride")).toBool(false));
				allowProgramCheck_->setChecked(false);
				proposalBox_->setVisible(true);
			}

			refreshHealth();
		});
	}

	void applyPending()
	{
		if (busy_ || pendingActions_.isEmpty())
			return;
		setBusy(true);
		statusLabel_->setText(QStringLiteral("Aplicando cambios en OBS..."));

		QJsonObject payload{
			{QStringLiteral("actions"), pendingActions_},
			{QStringLiteral("allowProgramMutation"), allowProgramCheck_->isChecked()}
		};

		postJson(QStringLiteral("/api/apply"), payload, [this](const QJsonObject &res, const QString &err) {
			setBusy(false);
			if (!err.isEmpty()) {
				appendLine(QStringLiteral("Bloqueado/Error"), err);
				refreshHealth();
				return;
			}
			QStringList appliedSummary;
			for (const auto &item : res.value(QStringLiteral("applied")).toArray())
				appliedSummary.append(item.toObject().value(QStringLiteral("summary")).toString());
			appendLine(QStringLiteral("OBS"), appliedSummary.join(QStringLiteral(" | ")));
			clearProposal();
			refreshHealth();
		});
	}

	void getJson(const QString &path, std::function<void(const QJsonObject &, const QString &)> cb)
	{
		QNetworkRequest req{QUrl(kOrigin + path)};
		auto *reply = net_.get(req);
		QObject::connect(reply, &QNetworkReply::finished, this, [reply, cb = std::move(cb)] {
			reply->deleteLater();
			const QByteArray raw = reply->readAll();
			if (reply->error() != QNetworkReply::NoError) {
				const auto doc = QJsonDocument::fromJson(raw).object();
				const QString msg = doc.value(QStringLiteral("error")).toString(reply->errorString());
				cb(QJsonObject(), msg);
				return;
			}
			cb(QJsonDocument::fromJson(raw).object(), QString());
		});
	}

	void postJson(const QString &path, const QJsonObject &body, std::function<void(const QJsonObject &, const QString &)> cb)
	{
		QNetworkRequest req{QUrl(kOrigin + path)};
		req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
		auto *reply = net_.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
		QObject::connect(reply, &QNetworkReply::finished, this, [reply, cb = std::move(cb)] {
			reply->deleteLater();
			const QByteArray raw = reply->readAll();
			if (reply->error() != QNetworkReply::NoError) {
				const auto doc = QJsonDocument::fromJson(raw).object();
				const QString msg = doc.value(QStringLiteral("error")).toString(reply->errorString());
				cb(QJsonObject(), msg);
				return;
			}
			cb(QJsonDocument::fromJson(raw).object(), QString());
		});
	}
};

QPointer<AgentDockWidget> g_dock;
QPointer<QAction> g_toolsAction;

} // namespace

bool obs_module_load()
{
	g_dock = new AgentDockWidget();
	if (!obs_frontend_add_dock_by_id(kDockId, "Agent IA OBS", g_dock.data())) {
		delete g_dock.data();
		g_dock = nullptr;
		return false;
	}

	g_toolsAction = static_cast<QAction *>(obs_frontend_add_tools_menu_qaction("Agent IA OBS: conexion"));
	if (g_toolsAction) {
		QObject::connect(g_toolsAction, &QAction::triggered, g_dock.data(), [] {
			if (g_dock)
				g_dock->showSettings();
		});
	}
	return true;
}

void obs_module_unload()
{
	delete g_toolsAction.data();
	obs_frontend_remove_dock(kDockId);
	if (g_dock)
		delete g_dock.data();
}
