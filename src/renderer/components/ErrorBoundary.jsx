// components/ErrorBoundary.jsx — 局部错误边界：单个面板崩溃不再白屏整个应用
import React from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Text } from '@astryxdesign/core/Text';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // 保留到控制台，方便 AKER_VERBOSE=1 时排查
    console.error('[' + (this.props.label || 'panel') + '] 渲染失败', error, info);
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="panel-error" role="alert">
        <Card padding={4} variant="red">
          <Text type="label" weight="semibold">{this.props.label || '面板'}渲染出错</Text>
          <Text type="supporting" color="secondary">{String(error && error.message || error)}</Text>
          <Button label="重试" size="sm" onClick={this.reset} />
        </Card>
      </div>
    );
  }
}
