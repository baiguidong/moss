// Only the desktop main-window IPC goes through this policy. Web and App
// callers share the base launch builder without acquiring desktop privileges.
export function createDesktopTerminalResolver({
  resolveLaunch, getSession, getSettings, getHostPermissionMode, isReadOnly, isAppSession, assertAllowed, confirm,
}) {
  return async ({ action, sessionId } = {}, mode = 'open') => {
    const session = getSession(sessionId);
    const launch = await resolveLaunch({ sessionId, action });
    const { terminalHost, codexScrollback } = getSettings();
    const canBypass = () => session?.agentMode === 'local' && !session.deleted
      && !session.isSubAgent && !session.parentSessionId && !session.pendingPlanApproval
      && !session.readOnly && !session.resumeReadOnlyReason && !isReadOnly(session) && !isAppSession(session)
      && session.permissionMode === 'bypassPermissions'
      && getHostPermissionMode(session.permissionMode, 'default') === 'bypassPermissions';
    let bypass = false;
    const verify = () => {
      assertAllowed();
      if (!session || session !== getSession(sessionId) || session.deleted || session.workspace !== launch.cwd
          || session.agentMode === 'remote-direct') throw new Error('会话已变更，请重新打开终端。');
      if (action === 'resume' && (session.busy || isReadOnly(session) || !session.underlyingSessionId)) {
        throw new Error('会话状态已变更，暂时无法跟随。');
      }
      if (bypass && !canBypass()) throw new Error('权限已变更，请重新打开 Codex。');
    };
    verify();
    const args = [...launch.args];
    if (action === 'codex') {
      if (codexScrollback !== false) args.push('--no-alt-screen');
      if (mode === 'resume') args.push('resume');
      if (mode === 'open' && canBypass()) {
        const { response } = await confirm({
          type: 'warning', title: 'Codex 权限', message: '本次启动是否允许 Codex 完全放行？',
          detail: '完全放行会关闭 Codex 审批和沙箱，允许读写文件和执行任意命令。主会话权限变更后，请退出并重新打开 Codex。\n\n工作目录：' + launch.cwd,
          buttons: ['保留默认保护', '本次完全放行', '取消'], defaultId: 0, cancelId: 2, noLink: true,
        });
        if (response !== 0 && response !== 1) return null;
        bypass = response === 1;
        verify();
        if (bypass) args.push('--yolo');
      }
    }
    return { ...launch, action, args, terminalHost, verify };
  };
}
