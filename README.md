# MyBatis Jump (Local)

一个轻量的本地 VS Code 扩展：在 Java MyBatis Mapper 接口和 XML Mapper 之间通过 `Cmd/Ctrl + 点击` 跳转。不依赖 Red Hat Java 或 MybatisX，不会额外启动第二套 Java 语言服务器。

## 功能

- **Java → XML**：在 Java Mapper 接口的方法名上 `Cmd/Ctrl + 点击`，跳转到 XML 中对应 `id` 的 `<select>` / `<insert>` / `<update>` / `<delete>` / `<sql>` 节点。
- **XML → Java**：在 XML 节点的 `id` 属性值上 `Cmd/Ctrl + 点击`，跳转到 Java Mapper 接口中的方法声明。
- 通过 XML 的 `<mapper namespace="...">` 与 Java 接口全限定名自动建立关联。
- 保存、新建、删除 XML 文件后自动更新索引。
- 命令面板提供 `MyBatis Jump: Refresh XML Index` 手动刷新索引。

## 安装

将本目录复制为 VS Code 扩展目录下的 `local.mybatis-jump-0.0.1`：

```bash
cp -R vscode-mybatis-jump ~/.vscode/extensions/local.mybatis-jump-0.0.1
```

然后完整退出并重新打开 VS Code（或执行 `Developer: Reload Window`）。

## 使用示例

Java Mapper：

```java
@Mapper
public interface CFlowRemindMapper extends BaseMapper<CFlowRemind> {
    List<CFlowRemind> selectByStaffId(@Param("staffId") Long staffId,
                                      @Param("isProject") Integer isProject);
}
```

XML Mapper：

```xml
<mapper namespace="com.ffcs.iod.ms.workflow.custom.mapper.CFlowRemindMapper">
  <select id="selectByStaffId" resultMap="BaseResultMap">
    ...
  </select>
</mapper>
```

按住 `Cmd`（Windows/Linux 为 `Ctrl`）点击 Java 方法名 `selectByStaffId` 可跳到 XML 的 `<select id="selectByStaffId">`；点击 XML 的 `id` 值可跳回 Java 方法。

## 文件说明

```text
.
├── extension.js          # VS Code 扩展入口、DefinitionProvider 与索引管理
├── lib/parser.js         # Java Mapper / XML Mapper 轻量解析
└── package.json          # 扩展清单
```

## 说明

- 索引范围：当前工作区内的 `**/*.xml`，排除 `node_modules`、`build`、`out`、`target`、`.git`、`.gradle`、`.idea`。
- Java 方法和 XML 语句的匹配依据：XML `mapper` 的 `namespace` 等于 Java 接口的全限定名，且语句 `id` 等于方法名。
- 没有注册 Java 到 Java 或 XML 到 XML 的其他跳转逻辑，保持扩展足够轻量。
